import { calc } from "../lib/calc.ts";
import { baht, formatBaht } from "../lib/money.ts";
import type { Calc, Flow, GoodsDef, Move, Place, PropDef, Station, Step } from "./types.ts";

/** ยอดก่อนภาษี ภาษี 7% และยอดรวม */
export interface Amount { base: bigint; vat: bigint; total: bigint }

export const vatLines = ({ base, vat }: Amount, vatLabel: string, totalLabel: string, tiles: { vat?: string; total?: string } = {}): Calc[] => [
  calc(vatLabel, `${formatBaht(base)} × 7%`, "บาท", tiles.vat),
  calc(totalLabel, `${formatBaht(base)} + ${formatBaht(vat)}`, "บาท", tiles.total),
];

export const zero = baht("0.00");

/** เอกสารทุกใบที่งานนี้ใช้ เรียงตามที่ออกก่อนหลัง */
export function papersUsed(steps: Step[], papers: Record<string, PropDef>): PropDef[] {
  const ids = new Set(steps.flatMap((step) => step.moves.map((move) => move.prop)));
  return [...ids].flatMap((id) => papers[id] ?? []);
}

/** จอแขวนลงมาก่อน แล้วฉายเอกสารทีละใบ */
export const showOnScreen = (papers: PropDef[]): Move[] =>
  papers.map(({ id }, index) => ({ prop: id, to: "screen", start: 2.1 + index * 0.3, duration: 0.35 }));

/** จุดงานที่ขั้นใดขั้นหนึ่งใช้ รวมต้นทางและปลายทางของสินค้า */
export function stationsUsed(stations: Station[], steps: Step[], goods: GoodsDef[]): Flow["stations"] {
  const used = new Set<Place>([
    ...goods.map((item) => item.origin),
    ...steps.flatMap((step) => [...step.focus, ...step.moves.map((move) => move.to)]),
  ]);
  return stations.filter((station) => used.has(station.id));
}
