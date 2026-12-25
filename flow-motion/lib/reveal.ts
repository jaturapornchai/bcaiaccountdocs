import type { Flow, Tile } from "../flows/types.ts";
import { stepLength } from "./motion.ts";
import { tileChange } from "./results.ts";

/** จังหวะเผยผลลัพธ์ ทีละจุด เพื่อให้สายตาตามได้ */
export type Cue =
  | { kind: "calc"; index: number }
  | { kind: "tile"; index: number }
  | { kind: "line"; index: number }
  | { kind: "same" }
  | { kind: "balance" }
  | { kind: "history" };
/** moving = ดูภาพ, reveal = ผลลัพธ์กำลังเผยทีละจุด, done = จบขั้น */
export type Phase = "moving" | "reveal" | "done";
/** at = วินาทีนับจากภาพของขั้นเล่นจบ */
export type TimedCue = Cue & { at: number };

/** เวลาที่ตัวเลขลอยจากฉากมาถึงช่องยอด */
export const FLIGHT_MS = 450;
const CALC_GAP = 0.75;
const TILE_GAP = 0.85;
const LINE_GAP = 0.4;
const HOLD = 1;

/** ลำดับ: วิธีคำนวณแต่ละบรรทัดแล้วผลลอยไปลงช่องยอด → ยอดอื่นที่เปลี่ยน → ตารางทุกขั้น → บรรทัดบัญชีทีละบรรทัด → เดบิตเท่ากับเครดิต */
export function revealCues(flow: Flow, position: number): TimedCue[] {
  const step = flow.steps[position - 1];
  if (!step) return [];
  const cues: TimedCue[] = [];
  let at = 0.1;
  const add = (cue: Cue, gap: number) => {
    cues.push({ ...cue, at });
    at += gap;
  };
  const waiting = new Set(flow.tiles.filter((tile) => tileChange(flow, tile, position) !== 0n));
  const showTile = (tile: Tile) => {
    waiting.delete(tile);
    add({ kind: "tile", index: flow.tiles.indexOf(tile) }, TILE_GAP);
  };
  step.calc?.forEach((line, index) => {
    add({ kind: "calc", index }, CALC_GAP);
    const tile = flow.tiles.find((item) => item.label === line.tile);
    if (tile && waiting.has(tile)) showTile(tile);
  });
  [...waiting].forEach(showTile);
  // ตารางทุกขั้นอยู่เหนือรายการบัญชี จึงเผยก่อน สายตาไล่ลงทางเดียว
  add({ kind: "history" }, 0.7);
  (step.gl ?? step.checks ?? step.compare?.rows ?? []).forEach((_, index) => add({ kind: "line", index }, LINE_GAP));
  if (step.gl) add({ kind: "balance" }, 0.7);
  else if (!step.checks && !step.compare) add({ kind: "same" }, 0.7);
  return cues;
}

/** สถานะการเผยผลลัพธ์ที่ทุกส่วนของหน้าจอใช้ร่วมกัน */
export interface Reveal {
  /** ขั้นที่กำลังแสดงผล ระหว่างดูภาพยังเป็นขั้นก่อนหน้า */
  position: number;
  seen: (kind: Cue["kind"], index?: number) => boolean;
  now: (kind: Cue["kind"], index?: number) => boolean;
  cue: Cue | undefined;
  live: boolean;
}

/** beat = จำนวนจังหวะที่เผยแล้ว */
export function readReveal(flow: Flow, position: number, phase: Phase, beat: number): Reveal {
  const live = phase === "reveal";
  const passed = live ? revealCues(flow, position).slice(0, beat) : [];
  const cue = passed.at(-1);
  const is = (item: Cue | undefined, kind: Cue["kind"], index?: number) =>
    item?.kind === kind && (!("index" in item) || item.index === index);
  return {
    position: phase === "moving" ? position - 1 : position,
    seen: (kind, index) => !live || passed.some((item) => is(item, kind, index)),
    now: (kind, index) => is(cue, kind, index),
    cue,
    live,
  };
}

/** ความยาวทั้งขั้น รวมภาพและการเผยผลลัพธ์ */
export function playLength(flow: Flow, position: number): number {
  return stepLength(flow.steps[position - 1]) + (revealCues(flow, position).at(-1)?.at ?? 0) + HOLD;
}

export interface Play {
  flow: Flow;
  position: number;
  run: number;
  phase: Phase;
  /** จำนวนจังหวะของผลลัพธ์ที่เผยแล้ว */
  beat: number;
}

/** ต้นเรื่องของงาน ยังไม่เดินขั้นใด */
export const opening = (flow: Flow): Play => ({ flow, position: 0, run: 0, phase: "done", beat: Infinity });

/** ขั้นที่เล่นค้างอยู่ใช้ได้กับงานเดิมเท่านั้น เปลี่ยนงานเมื่อใดกลับไปต้นเรื่อง เพราะงานใหม่อาจมีขั้นน้อยกว่า */
export const playFor = (held: Play, flow: Flow): Play => (held.flow === flow ? held : opening(flow));
