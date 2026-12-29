// ผังเอกสารของหนึ่งกรณี คิดจากการเคลื่อนไหวชุดเดียวกับฉากสามมิติ เอกสาร สินค้า และเงินจึงไปที่เดียวกันทั้งสองโหมด
import type { Flow, Station, StationId } from "../flows/types.ts";

export interface DocState { doc: string; name: string; status: string; left?: string; approval?: string; changed: boolean }
/** rows[0] = ก่อนเริ่ม links[n] = ขั้นที่ n ดึงใบไหน (from) ทำกับใบไหน (on) และออกใบไหน (made) */
export interface DocStatus { rows: DocState[][]; links: { from: string[]; on: string[]; made: string[] }[] }

type Kind = "paper" | "goods" | "money";
export interface Trip { kind: Kind; from: number; to: number; tag?: string }
export interface ChartStep { title: string; doc: string; row: number; trips: Trip[]; made?: string }
interface Spot { step: number; row: number }
export interface Link { from: Spot; to: Spot; kind: "pull" | "same" | "next" | "undo" }
export interface Chart { lanes: Station[]; steps: ChartStep[]; links: Link[] }

export const CHART = { lane: 78, column: 164, head: 84, gutter: 10, card: { width: 140, height: 56 } };
/** ลำดับแถว: คนในสำนักงาน คู่ค้า คลัง แล้วบัญชีและการเงิน */
const LANES: StationId[] = ["requester", "approver", "purchasing", "sales", "supplier", "customer", "maker", "branch", "warehouse", "accounting", "finance", "bank", "revenue"];

export function chartOf(flow: Flow, docs?: string[], status?: DocStatus): Chart {
  const work = flow.steps.filter((step) => !step.checks && !step.compare);
  const papers = new Map(flow.props.map((prop) => [prop.id, prop]));
  const boxes = new Map(flow.goods.map((item) => [item.id, item]));
  const at = new Map<string, StationId>(flow.goods.map((item) => [item.id, item.origin]));
  const used = new Set<StationId>();
  const plans = work.map((step, index) => {
    const trips: { kind: Kind; from: StationId; to: StationId; tag?: string }[] = [];
    let home: StationId | undefined;
    let held: string | undefined;
    for (const move of step.moves) {
      if (move.to === "screen") continue;
      const to = move.to;
      const prop = papers.get(move.prop);
      if (prop?.kind === "coins") {
        const from = move.from ?? prop.origin ?? "finance";
        if (from !== to) trips.push({ kind: "money", from, to });
        continue;
      }
      if (boxes.has(move.prop)) {
        const from = at.get(move.prop)!;
        const { boxes: count } = boxes.get(move.prop)!;
        if (from !== to && !trips.some((trip) => trip.kind === "goods" && trip.from === from && trip.to === to)) trips.push({ kind: "goods", from, to, tag: step.tags?.[move.prop]?.[1] ?? `${count} กล่อง` });
        at.set(move.prop, to);
        continue;
      }
      if (!prop) continue;
      const before = at.get(move.prop);
      if (!home) {
        // ใบใหม่ออกที่จุดเริ่ม ส่วนใบเดิมที่ส่งต่อ กล่องอยู่ที่จุดที่กำลังทำ
        home = before ? to : prop.origin ?? to;
        held = move.prop;
        if (!before && home !== to) trips.push({ kind: "paper", from: home, to });
      } else if (move.prop === held && before && before !== to) trips.push({ kind: "paper", from: before, to });
      at.set(move.prop, to);
    }
    const row = home ?? step.focus[0] ?? "accounting";
    [row, ...trips.flatMap(({ from, to }) => [from, to])].forEach((id) => used.add(id));
    return { title: step.title, doc: docs?.[index] ?? "", row, trips, held };
  });
  const lanes = LANES.filter((id) => used.has(id)).map((id) => flow.stations.find((station) => station.id === id)!).filter(Boolean);
  const rowOf = (id: StationId) => lanes.findIndex((station) => station.id === id);
  const steps = plans.map(({ title, doc, row, trips }, index): ChartStep => ({
    title, doc, row: rowOf(row), trips: trips.map((trip) => ({ ...trip, from: rowOf(trip.from), to: rowOf(trip.to) })), made: status?.links[index + 1]?.made[0],
  }));
  /** จุดสุดท้ายที่เอกสารของขั้นนั้นไปถึง */
  const end = (step: number): Spot => ({ step, row: steps[step].trips.filter(({ kind }) => kind === "paper").at(-1)?.to ?? steps[step].row });
  const madeAt = new Map(steps.flatMap(({ made }, step) => (made ? [[made, step] as const] : [])));
  docs?.forEach((doc, step) => { if (doc && !madeAt.has(doc)) madeAt.set(doc, step); });
  const links = steps.flatMap(({ row }, step): Link[] => {
    const to = { step, row };
    const told = status?.links[step + 1];
    const known = (list: string[] = []) => list.flatMap((doc) => (madeAt.has(doc) && madeAt.get(doc)! < step ? [madeAt.get(doc)!] : []));
    const undo = /ยกเลิก/.test(steps[step].title) || told?.on.some((doc) => status!.rows[step + 1].some((item) => (item.doc || item.name) === doc && item.status.startsWith("ยกเลิก") && item.changed));
    const pulled = known(told?.from).map((from): Link => ({ from: end(from), to, kind: "pull" }));
    const acted = known(told?.on).map((from): Link => ({ from: end(from), to, kind: undo ? "undo" : "same" }));
    if (pulled.length || acted.length) return [...pulled, ...acted];
    const same = plans.slice(0, step).findLastIndex(({ held }) => held && held === plans[step].held);
    if (same >= 0) return [{ from: end(same), to, kind: undo ? "undo" : "same" }];
    return step ? [{ from: end(step - 1), to, kind: "next" }] : [];
  });
  return { lanes, steps, links };
}
