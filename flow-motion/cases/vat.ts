// ประเภทภาษี 4 แบบของกรณีเดียวกัน ราคาที่พิมพ์เท่าเดิม ตัวเลขที่คิดจากราคานั้นเปลี่ยนตาม
// กรณีของเราคิดไว้แล้วใน builder/vat_types.py ไฟล์นี้คิดฉากของเจ้าของคู่มือด้วยกฎเดียวกัน
import { calc, evaluate, running } from "../lib/calc.ts";
import { baht, formatBaht, formatFine, groupDigits } from "../lib/money.ts";
import { tileChange, tileValue } from "../lib/results.ts";
import type { Calc, Flow, GlLine, Step } from "../flows/types.ts";

export type VatType = "แยกนอก" | "รวมใน" | "ภาษีศูนย์" | "ไม่กระทบภาษี";
export const VAT_TYPES: VatType[] = ["แยกนอก", "รวมใน", "ภาษีศูนย์", "ไม่กระทบภาษี"];
export const GLOSS: Record<VatType, string> = {
  แยกนอก: "ราคาที่พิมพ์ยังไม่รวมภาษี", รวมใน: "ราคาที่พิมพ์รวมภาษีแล้ว",
  ภาษีศูนย์: "อัตราร้อยละ 0 แต่ยังเข้ารายงานภาษี", ไม่กระทบภาษี: "ไม่คิดภาษีและไม่เข้ารายงานภาษี",
};

/** บิลหนึ่งใบ typed = ราคารวมที่พิมพ์ count = จำนวน × ราคา ถ้าเรื่องบอกไว้ */
export interface Bill { typed: string; type: VatType; count: string }

const half = (top: bigint, bottom: bigint) => (top * 2n + bottom) / (bottom * 2n);
export function split(typed: bigint, type: VatType): { base: bigint; vat: bigint; total: bigint } {
  if (type === "แยกนอก") return { base: typed, vat: half(typed * 7n, 100n), total: typed + half(typed * 7n, 100n) };
  if (type === "รวมใน") return { base: typed - half(typed * 7n, 107n), vat: half(typed * 7n, 107n), total: typed };
  return { base: typed, vat: 0n, total: typed };
}

/** ภาษีที่อยู่ในราคา = ยอดรวม × 7 ÷ 107 ปัดครั้งเดียว ที่เหลือคือยอดก่อนภาษี จึงบวกกลับได้เท่ายอดรวมเสมอ */
export function taxInside(total: bigint): Calc[] {
  const formula = `${formatBaht(total)} × 7 ÷ 107`;
  const [top, bottom] = evaluate(formula);
  const { vat } = split(total, "รวมใน");
  const exact = (top * 100n) % bottom === 0n;
  return [
    { label: "ภาษีที่อยู่ในราคา", formula, result: vat, unit: "บาท", ...(exact ? {} : { before: `${formatFine((top * 10000n) / bottom, 4)}…` }) },
    calc("ยอดก่อนภาษี", `${formatBaht(total)} − ${formatBaht(vat)}`, "บาท"),
  ];
}

/** วิธีคิดของบิล จากราคาที่พิมพ์ไปถึงยอดก่อนภาษีและภาษี taxed = ภาษีที่ลงบัญชีจริง บิลที่หักมัดจำคิดภาษีจากยอดอื่น จึงไม่แสดงสูตร */
export function billLines({ typed, type, count }: Bill, taxed: bigint | undefined): Calc[] {
  const price = baht(typed);
  const lines = count ? [calc("จำนวน × ราคาที่พิมพ์", count, "บาท")] : [];
  const { vat } = split(price, type);
  if (type === "ไม่กระทบภาษี" || (taxed ?? 0n) !== vat) return lines;
  if (type === "ภาษีศูนย์") return [...lines, calc("ภาษี 0%", `${formatBaht(price)} × 0%`, "บาท")];
  if (type === "รวมใน") return [...lines, ...taxInside(price)];
  const formula = `${formatBaht(price)} × 7%`;
  const [top, bottom] = evaluate(formula);
  const exact = (top * 100n) % bottom === 0n;
  return [...lines, { label: "ภาษี 7%", formula, result: vat, unit: "บาท", ...(exact ? {} : { before: formatFine((top * 10000n) / bottom, 4).replace(/0+$/, "") }) }];
}

/** บรรทัดผลของบิล ใช้คำเดียวกับ result_of ใน builder/vat_types.py */
export function resultOf(name: string, { base, vat, total }: { base: bigint; vat: bigint; total: bigint }, type: VatType): string {
  const show = (value: bigint) => (value % 100n ? formatBaht(value) : groupDigits(value / 100n));
  if (vat) return `${name} ${show(base)} + ภาษี ${show(vat)} = ${show(total)} บาท`;
  return `${name} ${show(base)} บาท ${type === "ภาษีศูนย์" ? "ภาษี 0 แต่เข้ารายงานภาษี" : "ไม่เข้ารายงานภาษี"}`;
}

/** ราคาที่พิมพ์ของบิลในฉากของเจ้าของ แยกตามฉากและรหัสขั้น name = ชื่อยอดก่อนภาษี */
const SCENE_BILLS: Record<string, Record<string, { typed: string; name: string; count?: string }>> = {
  "purchase-together": { receive: { typed: "10000.00", name: "ทุน", count: "10 × 1,000.00" } },
  "purchase-cash": { receive: { typed: "10000.00", name: "ทุน", count: "10 × 1,000.00" } },
  "purchase-goodsFirst": { receive: { typed: "10000.00", name: "ทุน", count: "10 × 1,000.00" } },
  "purchase-noInvoice": { receive: { typed: "10000.00", name: "ทุน", count: "10 × 1,000.00" } },
  "sales-billed": { sale: { typed: "300.00", name: "ยอดขาย", count: "2 × 150.00" } },
  "sales-cash": { sale: { typed: "150.00", name: "ยอดขาย", count: "1 × 150.00" } },
  "sales-return": { sale: { typed: "285.00", name: "ยอดขาย" }, return: { typed: "142.50", name: "ลดยอดขาย" } },
  "sales-debit": { sale: { typed: "285.00", name: "ยอดขาย" }, return: { typed: "142.50", name: "ลดยอดขาย" }, debit: { typed: "19.00", name: "ยอดขาย" } },
};
export const sceneTyped = (flow: Flow, step: string): string | undefined => SCENE_BILLS[flow.id.split("-").slice(0, 2).join("-")]?.[step]?.typed;
/** ฉากที่เรื่องต้องมีใบกำกับภาษี จึงไม่มีแบบที่ไม่มีภาษี */
const TAXED_ONLY = ["purchase-noInvoice"];
/** สิ่งที่ทำในแต่ละขั้นของฉาก ใช้ร่วมกันทุกประเภทภาษี */
const BUY = {
  pr: "ขอซื้อ 10 หน่วย", "pr-approve": "อนุมัติซื้อ 10 หน่วย (ถ้าใช้การอนุมัติ)", po: "สั่งซื้อ 10 หน่วย หน่วยละ 1,000 บาท",
  "po-approve": "อนุมัติใบสั่งซื้อ (ถ้าใช้การอนุมัติ)", bill: "บิลมาแล้ว ตั้งหนี้", "tax-invoice": "ได้ใบกำกับภาษี ใช้สิทธิได้", pay: "จ่ายผู้ขายเต็มจำนวน", check: "เทียบยอดบนจอกับรายการตรวจ",
};
const sell = (count: number) => ({
  quote: `เสนอราคา ${count} ชิ้น ชิ้นละ 150 บาท`, "quote-approve": `อนุมัติราคา ${count} ชิ้น (ถ้าใช้การอนุมัติ)`, order: `ลูกค้าสั่ง ${count} ชิ้น`,
  "order-approve": "อนุมัติใบสั่งขาย (ถ้าใช้การอนุมัติ)", billing: "วางบิล", receive: "รับเงินเต็มจำนวน", check: "เทียบยอดบนจอกับรายการตรวจ",
});
const BACK = { sale: "ขาย 2 ชิ้น ชิ้นละ 150 บาท ลด 5%", return: "รับคืน 1 ชิ้น ลดหนี้ในบิลเดิม", debit: "คิดราคาขาดไป 20 บาท เรียกเก็บเพิ่มหลังลด 5%", check: "เทียบยอดบนจอกับรายการตรวจ" };
const SCENE_ACTS: Record<string, Record<string, string>> = {
  "purchase-together": { ...BUY, receive: "รับของ 10 หน่วยพร้อมบิล แล้วตั้งหนี้" },
  "purchase-cash": { ...BUY, receive: "รับของ 10 หน่วยพร้อมบิล จ่ายสดทันที" },
  "purchase-goodsFirst": { ...BUY, receive: "รับของ 10 หน่วย บิลยังไม่มา" },
  "purchase-noInvoice": { ...BUY, receive: "รับของ 10 หน่วย ใบกำกับยังไม่มา" },
  "sales-billed": { ...sell(2), sale: "ขาย 2 ชิ้น ชิ้นละ 150 บาท เป็นเงินเชื่อ" },
  "sales-cash": { ...sell(1), sale: "ขาย 1 ชิ้น 150 บาท รับเงินสด" },
  "sales-return": BACK, "sales-debit": BACK,
};
const sceneOf = ({ id }: Flow) => id.split("-").slice(0, 2).join("-");
export const sceneTypes = (scene: string): VatType[] => {
  const id = scene.replace("/", "-");
  return SCENE_BILLS[id] ? (TAXED_ONLY.includes(id) ? VAT_TYPES.slice(0, 2) : VAT_TYPES) : [];
};
export const sceneActs = (flow: Flow): string[] => flow.steps.map(({ id }) => SCENE_ACTS[sceneOf(flow)][id]);

/** ยอดเดิมทุกตัวของฉากที่ขึ้นกับภาษี กับยอดใหม่ */
function amounts(scene: string, type: VatType): Map<bigint, bigint> {
  const made = new Map<bigint, bigint>();
  let owed = [0n, 0n];
  for (const [step, { typed }] of Object.entries(SCENE_BILLS[scene])) {
    const [was, now] = [split(baht(typed), "แยกนอก"), split(baht(typed), type)];
    for (const key of ["base", "vat", "total"] as const) made.set(was[key], now[key]);
    const sign = step === "return" ? -1n : 1n;
    owed = [owed[0] + sign * was.total, owed[1] + sign * now.total];
    made.set(owed[0], owed[1]);
  }
  return made;
}

/** ฉากของเจ้าของเมื่อเลือกประเภทภาษีอื่น: คู่บัญชีเปลี่ยนตามกฎ ช่องยอดคิดจากคู่บัญชีเอง และเขียนวิธีคำนวณใหม่ให้ตรง */
export function forVat(flow: Flow, type: VatType): Flow {
  const scene = sceneOf(flow);
  const bills = SCENE_BILLS[scene];
  if (!bills || type === "แยกนอก") return flow;
  const made = amounts(scene, type);
  const moved = (line: GlLine): GlLine => (line.account === "cost" || (line.account === "goods" && scene.startsWith("sales")) ? line : { ...line, amount: made.get(line.amount) ?? line.amount });
  const told = (text: string) => [...made].filter(([was, now]) => was !== now && was).reduce((all, [was, now]) =>
    all.replaceAll(new RegExp(`(?<![\\d,.])${formatBaht(was).replace(".", "\\.")}(?!\\d)`, "g"), `\u0000${formatBaht(now)}`), text).replaceAll("\u0000", "");
  const steps = flow.steps.map((step): Step => ({ ...step, gl: step.gl?.map(moved).filter(({ amount }) => amount !== 0n), checks: step.checks?.map(told), what: told(step.what), why: told(step.why) }));
  const next: Flow = { ...flow, steps };
  return {
    ...next, steps: steps.map((step, index): Step => {
      const bill = bills[step.id];
      const vat = step.gl?.filter(({ account }) => account.startsWith("vat")).map(({ amount }) => amount)[0];
      const tiles = flow.tiles.flatMap((tile) => {
        const by = tileChange(next, tile, index + 1);
        return by ? [running(tile.label, tileValue(next, tile, index), by, tile.unit)] : [];
      });
      return { ...step, calc: [...(bill ? billLines({ typed: bill.typed, type, count: bill.count ?? "" }, vat) : []), ...tiles] };
    }),
  };
}

/** ผลของแต่ละขั้นในฉาก ขั้นที่ไม่ใช่บิลใช้ใจความเดิมที่เปลี่ยนตัวเลขแล้ว */
export function sceneResults(flow: Flow, type: VatType, facts: string[]): string[] {
  const scene = sceneOf(flow);
  const show = (value: bigint) => (value % 100n ? formatBaht(value) : groupDigits(value / 100n));
  const made = [...amounts(scene, type)].filter(([was]) => was);
  return flow.steps.map(({ id }, index) => {
    const bill = SCENE_BILLS[scene][id];
    if (bill) return resultOf(bill.name, split(baht(bill.typed), type), type);
    return facts[index].replace(/(?<![\d,.]|ละ )(\d[\d,]*(?:\.\d+)?)(?= บาท)/g, (text) => {
      const value = baht(/\./.test(text) ? text.replaceAll(",", "") : `${text.replaceAll(",", "")}.00`);
      return show(made.find(([was]) => was === value)?.[1] ?? value);
    }).replace(type === "ภาษีศูนย์" || type === "ไม่กระทบภาษี" ? "รวมภาษี " : "\u0000", "");
  });
}
