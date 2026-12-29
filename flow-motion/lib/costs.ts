// ต้นทุนเข้าและออกของเอกสารที่กระทบสต็อก วางข้างราคาในบิลและยอดที่ลงบัญชีสินค้า ให้เทียบกันได้ในตารางเดียว
import type { Flow, Step } from "../flows/types.ts";
import { baht } from "./money.ts";
import { tileChange } from "./results.ts";

interface Sides { in: bigint; out: bigint }
export interface CostRow {
  position: number;
  title: string;
  quantity: Sides;
  /** null = ขั้นนี้แค่ลงบัญชีของเอกสารก่อนหน้า */
  cost: Sides | null;
  /** ยอดรวมของราคาที่พิมพ์ในบิล */
  bill: bigint | null;
  /** เดบิต (in) และเครดิต (out) ของบัญชีสินค้าหรือบัญชีซื้อ null = ขั้นนี้ไม่ลงบัญชีสินค้า */
  ledger: Sides | null;
  /** ยอดยกมา ลงบัญชีนอกกรณีนี้ จึงไม่นำไปเทียบกับบัญชี */
  opening: boolean;
  /** ที่มาของต้นทุน เมื่อช่องยอดของขั้นไม่ได้บอก */
  why?: string;
}
export interface Costs { rows: CostRow[]; places: number }
/** ต้นทุนจาก builder/stock_costs.tsv คีย์คือลำดับขั้น */
export type GivenCosts = Record<string, { side: "in" | "out" | "open" | "post"; count: string; unit: string; why: string }>;

const WORTH = /^มูลค่า(?!คูปอง|สุทธิ|เพิ่ม|ค้าง)/;
export const STOCK = /^(สต็อก(?!ใต้รหัส)|คลังใหญ่|หน้าร้าน|สินค้า [กขค]|ล็อต|ของฝากขาย|พัดลมในระบบ)/;
const GOODS = /^(สินค้า(คงเหลือ|สำเร็จรูป)|วัตถุดิบคงเหลือ|ซื้อสินค้า|ส่งคืนสินค้า|ส่งคืนและส่วนลด|ส่วนลดรับ)/;

const sides = (moves: bigint[]): Sides => ({
  in: moves.reduce((sum, by) => (by > 0n ? sum + by : sum), 0n), out: moves.reduce((sum, by) => (by < 0n ? sum - by : sum), 0n),
});
const some = (value: Sides) => value.in !== 0n || value.out !== 0n;
export const net = (value: Sides) => value.in - value.out;

/** card = บัญชีแบบต่อเนื่อง ใช้อ่านต้นทุนในสต็อกการ์ด books = วิธีลงบัญชีที่เลือกดูอยู่ */
export function costsOf(card: Flow, books: Flow, typed: (string | undefined)[] = [], given: GivenCosts = {}): Costs {
  const stock = card.tiles.filter(({ label, unit }) => STOCK.test(label) && !unit.startsWith("บาท"));
  const worth = card.tiles.filter(({ label, unit }) => WORTH.test(label) && unit.startsWith("บาท"));
  const places = worth.find((tile) => tile.places)?.places ?? 2;
  const posted = (from: Flow, { gl }: Step) => {
    const own = (gl ?? []).filter(({ account }) => GOODS.test(from.accounts[account].name));
    return own.length ? sides(own.map(({ side, amount }) => (side === "Dr" ? amount : -amount))) : null;
  };
  const rows = card.steps.flatMap((step, index): CostRow[] => {
    if (step.checks || step.compare) return [];
    const position = index + 1;
    const quantity = sides(stock.map((tile) => tileChange(card, tile, position)));
    const seen = sides(worth.map((tile) => tileChange(card, tile, position)));
    const kept = posted(card, step);
    const same = books.steps.find(({ id }) => id === step.id);
    const told = given[String(position)];
    if (!some(quantity) && !some(seen) && !kept) return [];
    let cost: Sides | null = some(seen) ? seen : kept ?? { in: 0n, out: 0n };
    if (told?.side === "post") cost = null;
    else if (told) cost = { in: 0n, out: 0n, [told.side === "out" ? "out" : "in"]: BigInt(told.count) * baht(`${told.unit}.00`) };
    const why = told && (told.side === "post" ? told.why : `${told.count} × ${told.unit} ${told.why}`);
    return [{ position, title: step.title, quantity, cost, bill: typed[index] ? baht(typed[index]!) : null, ledger: same ? posted(books, same) : null, opening: told?.side === "open", why }];
  });
  return { rows, places };
}
