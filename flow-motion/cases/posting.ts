// ทุกกรณีเลือกดูได้ทั้งแบบต่อเนื่อง (Perpetual) และสิ้นงวด (Periodic) ไฟล์นี้บอกว่าสองแบบต่างกันตรงไหน
import type { Calc, Flow, GlLine, Step, Tile } from "../flows/types.ts";
import type { Example, Mode } from "./read.ts";

export const METHODS: Record<Mode, string> = { perpetual: "ต่อเนื่อง (Perpetual)", periodic: "สิ้นงวด (Periodic)" };
const SHORT: Record<Mode, string> = { perpetual: "แบบต่อเนื่อง", periodic: "แบบสิ้นงวด" };
export const otherMode = (mode: Mode): Mode => (mode === "perpetual" ? "periodic" : "perpetual");

/** มีขั้นที่ลงบัญชีอย่างน้อยหนึ่งขั้น จึงมีให้เลือกวิธี */
export const posts = (example: Example): boolean =>
  Boolean(example.scene) || example.steps.some(({ lines }) => lines.perpetual || lines.periodic);

const COST_TILES = ["ต้นทุนขาย", "กำไรขั้นต้น"];
const LATER = "ต้นทุนขายยังไม่ลงบัญชีตอนนี้ จะคิดรวมตอนปิดงวด";

/** ฉากซื้อและขายของเจ้าของคู่มือลงบัญชีแบบต่อเนื่อง แปลงเป็นแบบสิ้นงวดตามกฎข้อ 3.4 ของคู่มือต้นทุน ส่วนฉากต้นทุนมีสองแบบในตัว */
export function forMode(flow: Flow, mode: Mode): Flow {
  if (mode === "perpetual" || flow.id.startsWith("cost-")) return flow;
  const example = flow.example.replace("แบบต่อเนื่อง (Perpetual)", "แบบสิ้นงวด (Periodic)");
  if (flow.id.startsWith("purchase-")) {
    const label = "ซื้อสินค้า";
    const rename = (line: Calc): Calc => ({
      ...line, label: line.label === "มูลค่าสินค้า" ? label : line.label, ...(line.tile === "มูลค่าสินค้า" ? { tile: label } : {}),
    });
    return {
      ...flow, example, accounts: { ...flow.accounts, goods: { name: label, code: "5111-00", normal: "Dr" } },
      tiles: flow.tiles.map((tile): Tile => (tile.label === "มูลค่าสินค้า" ? { ...tile, label, column: label, hint: "ยอดซื้อสะสม รอคิดต้นทุนขายตอนปิดงวด" } : tile)),
      steps: flow.steps.map((step) => ({ ...step, calc: step.calc?.map(rename) })),
    };
  }
  return {
    ...flow, example, tiles: flow.tiles.filter(({ label }) => !COST_TILES.includes(label)),
    steps: flow.steps.map((step): Step => {
      const costed = step.gl?.some(({ account }) => account === "cost");
      return {
        ...step, gl: step.gl?.filter(({ account }) => account !== "cost" && account !== "goods"),
        calc: step.calc?.filter((line) => !COST_TILES.includes(line.tile ?? line.label)),
        why: costed ? `${step.why.replace(/ ?ส่วนทุนของที่ส่งออกไป.*$/, "").replace("ต้นทุนขาย", "ทุนของที่ขาย")} ${LATER}` : step.why,
      };
    }),
  };
}

const names = (flow: Flow, lines: GlLine[]) => [...new Set(lines.map(({ account }) => flow.accounts[account].name))];
const join = (list: string[]) => (list.length > 1 ? `${list.slice(0, -1).join(", ")} และ${list.at(-1)}` : list[0]);

/** ข้อความใต้รายการบัญชีของแต่ละขั้น: วิธีที่เลือกต่างจากอีกวิธีตรงไหน ขั้นที่ไม่ลงบัญชีทั้งสองวิธีเว้นว่าง */
export function methodNotes(flow: Flow, other: Flow, mode: Mode): string[] {
  const that = SHORT[otherMode(mode)];
  const key = (from: Flow, lines: GlLine[]) => lines.map(({ account, side, amount }) => `${side} ${from.accounts[account].name} ${amount}`).join("|");
  return flow.steps.map((step) => {
    const here = step.gl ?? [];
    const twin = other.steps.find(({ id }) => id === step.id);
    const there = twin?.gl ?? [];
    if (!here.length && !there.length) return "";
    if (!here.length && names(other, there).some((name) => name.includes("ปัดเศษ"))) return `${SHORT[mode]}ไม่ต้องลงขั้นนี้ เพราะไม่มีเศษค้าง`;
    if (!here.length) return mode === "periodic" ? "แบบสิ้นงวดไม่ลงขั้นนี้ ต้นทุนไปคิดรวมตอนปิดงวด" : "แบบต่อเนื่องไม่ต้องลงขั้นนี้ ลงเฉพาะแบบสิ้นงวด";
    if (!there.length) return `${that}ไม่ลงขั้นนี้`;
    if (key(flow, here) === key(other, there)) return "ขั้นนี้สองแบบลงเหมือนกัน";
    const [mine, theirs] = [names(flow, here), names(other, there)];
    const [only, missing] = [mine.filter((name) => !theirs.includes(name)), theirs.filter((name) => !mine.includes(name))];
    if (only.length && missing.length) return `${that}ใช้ ${join(missing)} แทน ${join(only)}`;
    if (missing.length) return `${that}ลง ${join(missing)} ในขั้นนี้ด้วย`;
    return only.length ? `${that}ยังไม่ลง ${join(only)} ในขั้นนี้` : `${that}ใช้บัญชีเดียวกัน แต่ยอดต่างกัน`;
  });
}
