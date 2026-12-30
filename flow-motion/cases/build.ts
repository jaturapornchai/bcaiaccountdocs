import { showOnScreen, stationsUsed } from "../flows/shared.ts";
import type { Calc, Flow, GlLine, Move, PropDef, Stamp, StationId, Step, Tile } from "../flows/types.ts";
import { calc, evaluate, running } from "../lib/calc.ts";
import { baht, formatBaht } from "../lib/money.ts";
import { actFor } from "./acts.ts";
import type { Act } from "./acts.ts";
import { purchaseAct } from "./documents.ts";
import { goodsFrom, planLots, tagsAfter, timeTrips } from "./goods.ts";
import type { Pool } from "./goods.ts";
import type { CaseStep, Example, Line, Mode, UseCase, Value } from "./read.ts";
import { placeStations } from "./stage.ts";
import { SYSTEMS } from "./systems.ts";
import type { SystemId } from "./systems.ts";
import { billLines, split, taxInside } from "./vat.ts";
import { asTile, describeTile, isBank, isCash, isStock } from "./tiles.ts";
import type { TilePlan } from "./tiles.ts";

/** ยอดที่มีเฉพาะเมื่อลงต้นทุนทุกบิล */
export const PERPETUAL_ONLY = /เฉพาะแบบต่อเนื่อง/;
/** ช่องยอดหนึ่งช่องพร้อมยอดตั้งแต่ก่อนเริ่มจนจบทุกขั้น */
interface Column { key: string; page: string; plan: TilePlan; values: bigint[] }

const toBaht = (text: string) => baht(/\./.test(text) ? text.replace(/\.(\d)$/, ".$10") : `${text}.00`);
const fine = (text: string, places: number) => {
  const [whole, part = ""] = text.split(".");
  return BigInt(whole + part.padEnd(places, "0"));
};
/** ยอดเงินละเอียดกว่าสตางค์ แสดง 4 ตำแหน่ง */
const FINE = 4;
const rise = (values: bigint[], index: number) => values[index + 1] - values[index];
const history = (example: Example, index: number): Value[] => [example.opening[index], ...example.steps.map((step) => step.values[index])];

function readColumns(example: Example, mode: Mode): Column[] {
  return example.tiles.flatMap((tile, index) => {
    if (mode === "periodic" && PERPETUAL_ONLY.test(tile.label)) return [];
    const values = history(example, index).map((value) => ("balance" in value ? value.balance : null));
    if (values.some((value) => value === null)) return [];
    const texts = values as string[];
    const plan = describeTile(tile, texts.every((text) => /^-?\d+$/.test(text)));
    const deep = texts.some((text) => /\.\d{3,}$/.test(text));
    if (deep || (!plan.money && texts.some((text) => text.includes(".")))) {
      const places = deep ? FINE : 2;
      return [{ key: `t${index}`, page: tile.label, plan: { ...plan, places }, values: texts.map((text) => fine(text, places)) }];
    }
    return [{ key: `t${index}`, page: tile.label, plan, values: texts.map((text) => (plan.money ? toBaht(text) : BigInt(text))) }];
  });
}

/** ยอดที่คู่มือบอกเป็นข้อความ หรือยังไม่ระบุ เล่าในคำบรรยายแทนช่องตัวเลข */
function spokenValues(example: Example, index: number): string[] {
  return example.tiles.flatMap((tile, column) => {
    const all = history(example, column);
    if (all.every((value) => "balance" in value)) return [];
    const [before, after] = [all[index], all[index + 1]];
    if (JSON.stringify(before) === JSON.stringify(after) && "balance" in after) return [];
    const told = "said" in after ? after.said : tile.unit === "บาท" ? `${formatBaht(toBaht(after.balance))} บาท` : after.balance;
    return told === "–" || (JSON.stringify(before) === JSON.stringify(after) && told !== "ยังไม่ระบุ") ? [] : [`${tile.label}: ${told}`];
  });
}

/** จำนวน × ราคา ที่เขียนไว้ในคำอธิบาย ใช้เมื่อผลตรงกับยอดที่ลงบัญชีจริงเท่านั้น */
function priceLine(step: CaseStep, lines: Line[]): Calc[] {
  if (step.bill) {
    const tax = lines.find((item) => /^ภาษี(ซื้อ|ขาย)/.test(item.account));
    return billLines(step.bill, tax && baht(tax.amount));
  }
  const found = /([\d,]+) [ก-๙]+ @ ([\d,]+) บาท/.exec(step.detail);
  if (!found) return [];
  const line = calc("จำนวน × ราคา", `${found[1]} × ${formatBaht(toBaht(found[2].replaceAll(",", "")))}`, "บาท");
  if (lines.length && !lines.some((item) => baht(item.amount) === line.result)) return [];
  const formula = `${formatBaht(line.result)} × 7%`;
  const [top, bottom] = evaluate(formula);
  const taxed = lines.some((item) => /^ภาษี(ซื้อ|ขาย)/.test(item.account) && baht(item.amount) * bottom === top * 100n);
  if (taxed) return [line, calc("ภาษี 7%", formula, "บาท")];
  const { vat } = split(line.result, "รวมใน");
  const inside = /รวมใน/.test(step.detail) && lines.some((item) => /^ภาษี(ซื้อ|ขาย)/.test(item.account) && baht(item.amount) === vat);
  return inside ? [line, ...taxInside(line.result)] : [line];
}

interface Papers { props: PropDef[]; latest: Map<string, string>; visits: Map<string, Set<StationId>> }

/** เอกสารของขั้นนี้: พิมพ์ออกมา เดินไปตามจุด และประทับตรา */
function paperMoves(act: Act, name: string, kind: string, index: number, papers: Papers, short: boolean) {
  const last = [...papers.latest.values()].at(-1);
  let id = act.reuse ? papers.latest.get(typeof act.reuse === "string" ? act.reuse : "") ?? last : undefined;
  const places = act.route.filter((stop): stop is StationId => stop !== "stamp");
  if (!id) {
    const [title, code] = act.paper ?? [name, "ใบ"];
    id = `paper${index}`;
    const visits = new Set(places);
    // วางซ้ายขวาสลับกัน และซ้อนเมื่อไปโต๊ะเดียวกับใบก่อน เอกสารจึงไม่ทับกันพอดี
    const slot = papers.props.length % 2 ? 0.35 : -0.75;
    const shares = (other: PropDef) => [...papers.visits.get(other.id)!].some((stop) => visits.has(stop) && (stop === "warehouse" || other.slot === slot));
    const taken = new Set(papers.props.filter(shares).map((other) => other.stack ?? 0));
    let stack = 0;
    while (taken.has(stack)) stack += 1;
    papers.props.push({ id, kind: "paper", origin: act.from, title, code, color: act.color, slot, stack });
    papers.latest.set(kind, id);
    papers.visits.set(id, visits);
  } else for (const stop of places) papers.visits.get(id)!.add(stop);
  const moves: Move[] = [];
  const stamps: Stamp[] = [];
  let at = 0.2;
  for (const stop of short ? act.route.slice(0, 1) : act.route) {
    if (stop === "stamp") {
      stamps.push({ prop: id, at: at + 0.45 });
      at += 1.1;
      continue;
    }
    const duration = moves.length ? 1.5 : 1.8;
    moves.push({ prop: id, to: stop, start: at, duration });
    at += duration + 0.1;
  }
  return { moves, stamps, end: at };
}

/** ชื่อขั้นสั้นๆ บนเส้นขั้นตอน ชื่อที่ซ้ำกันใช้คำในวงเล็บหรือใส่ลำดับ */
function shortNames(names: string[]): string[] {
  const clean = (name: string) => name.replace(/ [A-Z]{2,}\d[\d-]*/g, "").replace(/^บันทึก(?=[ก-๙])(?!ขึ้นเงิน|สูตร|สมุด|ตัดแต้ม)/, "").trim();
  const base = names.map((name) => clean(name).replace(/ ?\([^)]*\)/g, "").trim() || clean(name));
  const told = names.map((name, index) => {
    const inner = /\(([^)]*)\)/.exec(name)?.[1];
    const twins = base.filter((other) => other === base[index]).length;
    return twins > 1 && inner ? `${base[index]} ${inner}` : base[index];
  });
  return told.map((name, index) => {
    const same = told.flatMap((other, at) => (other === name ? [at] : []));
    return same.length > 1 ? `${name} ${same.indexOf(index) + 1}` : name;
  });
}

interface Planned { act: Act; kind: string; title: string }

/** ผู้ขายกับลูกค้าในกรณีเดียวกันที่ไม่ต้องแยกสองอาคาร รวมเป็นคู่ค้าฝ่ายเดียว */
function mergeParties(plans: Planned[], separate: boolean): Partial<Record<StationId, string>> {
  const spots = new Set(plans.flatMap(({ act }) => [act.from, ...act.route]));
  if (separate || !spots.has("supplier") || !spots.has("customer")) return {};
  const swap = <T,>(value: T): T => (value === "supplier" ? "customer" as T : value);
  for (const { act } of plans) Object.assign(act, { from: swap(act.from), goods: swap(act.goods), money: swap(act.money), route: act.route.map(swap) });
  return { customer: "ลูกค้า / ผู้ขาย" };
}

const pageOf = (system: SystemId, id: string) => `../flow/cases-${SYSTEMS[system].page}.html#${id}`;

export function buildFlow(system: SystemId, source: UseCase, example: Example, mode: Mode): Flow {
  const columns = readColumns(example, mode);
  const said = example.steps.map((_, index) => spokenValues(example, index));
  const changed = example.steps.map((_, index) => said[index].length > 0 || columns.some(({ values }) => rise(values, index) !== 0n));
  const names = shortNames(example.steps.map((step) => step.name));
  const plans = example.steps.map((step, index): Planned => {
    if (system !== "pu") return { act: actFor(system, step.name, step.doc, step.detail, changed[index]), kind: names[index], title: names[index] };
    const { title, prefix, special: _, ...act } = purchaseAct(step.doc);
    return { act, kind: prefix, title };
  });
  if (system === "pu") shortNames(plans.map(({ title }) => title)).forEach((title, index) => { plans[index].title = title; });

  // สินค้า: ยอดที่ต่ำกว่าศูนย์ไม่มีของจริงให้ขยับ จึงนับเฉพาะส่วนที่มีของ
  const stocks = columns.filter(({ page }) => isStock(page));
  const real = stocks.filter(({ page }) => page.startsWith("ของจริง"));
  const main = real.length ? real : stocks;
  const branch = main.some(({ page }) => page.startsWith("คลังใหญ่")) ? columns.find(({ page }) => /^หน้าร้าน \(/.test(page)) : undefined;
  const held = ({ values }: Column) => values.map((value) => Number(value > 0n ? value : 0n));
  // ของวิ่งได้ถึงสองอาคารที่อยู่ข้างคลัง ถ้ามากกว่านั้นรวมผู้ขายกับลูกค้าเป็นฝ่ายเดียว
  const ends = new Set(plans.flatMap(({ act }, index) => (main.some(({ values }) => rise(values, index) !== 0n) ? [act.goods] : [])));
  const names_ = mergeParties(plans, ends.size === 2);
  const makers = new Set<string>();
  const pending = system === "pu" ? columns.find(({ page }) => page.startsWith("ค้างรับ")) : undefined;
  const pools = main.map((column, order): Pool => {
    const own = held(column);
    const away = branch && order === 0 ? held(branch) : own.map(() => 0);
    const events = plans.flatMap(({ act, title }, step): Pool["events"] => {
      const [warehouse, other] = [own[step + 1] - own[step], away[step + 1] - away[step]];
      if (!warehouse && !other) return [];
      if (act.goods === "maker" && warehouse && !(other && warehouse === -other)) makers.add(act.maker ?? "ของขาด / ของเกิน");
      const outbound = act.reversal ? "ยอดถูกกลับ" : act.goods === "customer" ? "ส่งลูกค้า" : act.goods === "supplier" ? "คืนผู้ขาย" : "ออกจากคลัง";
      return [{ step, warehouse, branch: other, other: act.goods, restores: Boolean(act.restores), inbound: title, outbound }];
    });
    const got = events.filter((event) => event.warehouse > 0 && !event.restores).reduce((sum, event) => sum + event.warehouse, 0);
    const ordered = pending ? plans.reduce((sum, { kind }, step) => (kind === "PO" ? sum + Number(rise(pending.values, step)) : sum), 0) : 0;
    const unit = system === "pu" ? "ชิ้น" : column.plan.unit || "หน่วย";
    return {
      unit, product: main.length > 1 ? column.plan.label.replace(/^สต็อก(ร้าน)?/, "").trim() || column.plan.label : "",
      warehouse: own[0], branch: away[0], events, waiting: Math.max(0, ordered - got),
    };
  });
  // กรณีที่สั่งซื้อแล้วยังไม่ได้รับของเลย ไม่มีช่องสต็อก แต่ของยังรออยู่ที่ผู้ขาย
  if (pending && !main.length) {
    const ordered = plans.reduce((sum, { kind }, step) => (kind === "PO" ? sum + Number(rise(pending.values, step)) : sum), 0);
    if (ordered) pools.push({ unit: "ชิ้น", product: "", warehouse: 0, branch: 0, events: [], waiting: ordered });
  }
  const lots = pools.flatMap(planLots);
  const goods = goodsFrom(lots);

  // เงิน: เดินเฉพาะเมื่อยอดเงินสดหรือเงินฝากของกิจการเปลี่ยนจริง
  const sum = (test: (label: string) => boolean, index: number) =>
    columns.filter(({ page }) => test(page)).reduce((total, { values }) => total + rise(values, index), 0n);
  const atBank = plans.some(({ act }) => act.from === "bank" || act.route.includes("bank") || act.money === "bank");
  const pay = (index: number): Pick<Move, "from" | "to"> | null => {
    const { money } = plans[index].act;
    if (money === "none") return null;
    const own = system === "pu" ? ["เงินสด / ธนาคาร"] : null;
    const cash = own ? sum((label) => own.includes(label), index) : sum(isCash, index);
    const bank = own ? 0n : sum(isBank, index);
    if (cash < 0n && bank > 0n) return atBank ? { from: "finance", to: "bank" } : null;
    if (cash > 0n && bank < 0n) return atBank ? { from: "bank", to: "finance" } : null;
    const total = cash + bank;
    if (total === 0n) return null;
    const near: StationId = atBank && cash === 0n && money !== "bank" ? "bank" : "finance";
    return total > 0n ? { from: money, to: near } : { from: near, to: money };
  };

  const papers: Papers = { props: [], latest: new Map(), visits: new Map() };
  const derived = system === "pu" ? purchaseTiles(example, mode, columns) : [];
  const tiles: { tile: Tile; values: bigint[] }[] = [
    ...columns.map(({ key, plan, values }) => ({ tile: asTile(plan, key, new Set<StationId>([plan.from])), values })), ...derived,
  ];
  // ชื่อหัวคอลัมน์ที่ย่อแล้วซ้ำกัน ใช้ชื่อเต็ม จะได้แยกออก
  const heads = tiles.map(({ tile }) => tile.column);
  for (const { tile } of tiles) if (heads.filter((head) => head === tile.column).length > 1) tile.column = tile.label;
  if (system === "pu") tiles.sort((a, b) => ORDER.indexOf(a.tile.label) - ORDER.indexOf(b.tile.label));

  const steps = example.steps.map((step, index): Step => {
    const { act, kind, title } = plans[index];
    const lines = step.lines[mode] ?? [];
    // ใบสั่งซื้อที่ต้องอนุมัติก่อน ยังไม่ส่งให้ผู้ขายจนกว่าจะประทับตรา
    const waits = kind === "PO" && plans.slice(index + 1).some((other) => other.kind === "APO");
    const paper = paperMoves(act, title, kind, index, papers, waits);
    const moving = lots.flatMap((lot, at) => lot.trips.filter((trip) => trip.step === index)
      .map((trip): Move => ({ prop: goods[at].id, to: trip.to, start: 0.2, duration: 10 })));
    const paid = pay(index);
    const moves = [...moving, ...paper.moves, ...(paid ? [{ prop: "cash", ...paid, start: paper.end, duration: 2.6 }] : [])];
    const goodsEnds = moving.length ? [act.goods === "branch" ? "branch" as const : act.goods, "warehouse" as const] : [];
    const focus = new Set<StationId>([
      ...moves.flatMap((move) => [move.to as StationId, move.from ?? []].flat()), ...(act.from ? [act.from] : []), ...goodsEnds,
      ...(lines.length ? ["accounting" as const] : []),
    ]);
    const calcs = [...priceLine(step, lines), ...tiles.flatMap(({ tile, values }): Calc[] => {
      const by = rise(values, index);
      return by && values[index] >= 0n && !tile.places ? [running(tile.label, values[index], by, tile.unit)] : [];
    })];
    return {
      id: `s${index + 1}`, title, menu: [step.doc === "ตั้งค่า / ตรวจสอบ" ? "" : step.doc, step.date].filter(Boolean).join(" · "),
      manual: pageOf(system, source.id), what: [step.detail || step.name, ...said[index]].join(" · "), why: reason(system, act, step, moving.length > 0, main.find(({ values }) => rise(values, index) !== 0n && (values[index] < 0n || values[index + 1] < 0n))?.values.slice(index, index + 2), columns.some(({ page }) => isCash(page) || isBank(page)) && !paid),
      focus: [...focus], moves, stamps: paper.stamps, tags: tagsAfter(lots, index),
      quantity: Object.fromEntries(tiles.map(({ tile, values }) => [(tile.source as { quantity: string }).quantity, rise(values, index)])),
      calc: calcs, gl: lines.length ? entry(lines) : undefined,
    };
  });
  steps.push({
    id: "check", title: "ตรวจผล", manual: pageOf(system, source.id), what: "จบกรณีนี้แล้ว เทียบยอดบนหน้าจอกับรายการตรวจด้านข้าง",
    why: source.care[0] ? `ระวัง: ${source.care[0]}` : "", focus: [], moves: showOnScreen(papers.props), checks: example.expect,
  });

  const coins: PropDef[] = steps.some((step) => step.moves.some((move) => move.prop === "cash"))
    ? [{ id: "cash", kind: "coins", origin: "finance", title: "เงิน", code: "", color: "#f59e0b", slot: 0 }] : [];
  const used = new Set<StationId>([
    ...goods.map((item) => item.origin), ...steps.flatMap((step) => [...step.focus, ...step.moves.flatMap((move) => (move.to === "screen" ? [] : [move.to]))]),
    ...(main.length ? ["warehouse" as const] : []),
  ]);
  const roads = new Set<StationId>(lots.flatMap((lot) => lot.trips.flatMap(({ to }) => [lot.origin, to])));
  const placed = placeStations({
    system, used, goods: roads, names: { ...partyNames(system, source.id), ...names_, ...(makers.size ? { maker: [...makers].join(" / ") } : {}) },
  });
  const stations = stationsUsed(placed, steps, goods).concat(placed.filter(({ id }) => id === "warehouse" && !steps.some((step) => step.focus.includes(id))
    && !goods.some((item) => item.origin === id))).sort((a, b) => placed.indexOf(a) - placed.indexOf(b));
  const here = new Set(stations.map(({ id }) => id));
  const flow: Flow = {
    id: `${example.id}-${mode}`, title: source.title, guide: { href: pageOf(system, source.id), text: "อ่านกรณีนี้แบบเต็ม" },
    example: notes(lots, goods, plans, makers), opening: Object.fromEntries(columns.map(({ key, values }) => [key, values[0]])),
    stations, props: [...papers.props, ...coins], goods, accounts: accountsOf(example, mode),
    tiles: tiles.map(({ tile }) => (here.has(tile.from) ? tile : { ...tile, from: stations[0].id })), steps,
  };
  return timeTrips(flow);
}

/** บิลที่ไม่มีภาษี คำอธิบายกลางที่พูดถึงภาษีต้องตัดส่วนนั้นออก */
const withoutTax = (why: string) => why.replace(/และ(ภาษีซื้อ|ภาษีขาย)(?=จึง|กลับ|ของ|ลด|เพิ่ม)/g, "").replace(/ภาษี(ซื้อ|ขาย)และ/g, "");
function reason(...told: Parameters<typeof reasonOf>): string {
  const [, , step] = told;
  const lines = step.lines.perpetual ?? step.lines.periodic;
  return lines && !lines.some(({ account }) => /^ภาษี(ซื้อ|ขาย)/.test(account)) ? withoutTax(reasonOf(...told)) : reasonOf(...told);
}

function reasonOf(system: SystemId, act: Act, step: CaseStep, carried: boolean, short: bigint[] | undefined, unpaid: boolean): string {
  const note = step.unposted ? "คู่มือยังไม่ระบุการลงบัญชีของขั้นนี้" : step.note;
  if (system === "pu") {
    const { special } = purchaseAct(step.doc);
    return special ? act.why : act.reversal && note ? `${note} ${act.why}` : note || act.why;
  }
  let why = unpaid && act.noMoney ? act.noMoney : act.sale ? saleWhy(step) : act.why;
  // ยอดติดลบไม่มีของจริงให้ขยับในภาพ จึงต้องบอกเป็นคำ
  if (short && act.sale) why = `${why} แต่ในระบบไม่มีของพอ สต็อกจึงติดลบ`;
  if (short && act.goods === "supplier" && short[1] > short[0]) why = `${why} ของที่เข้ามาไปปิดยอดที่ติดลบอยู่ก่อน`;
  return [carried && act.withGoods ? `${why} และ${act.withGoods}` : why, note].filter(Boolean).join(" · ");
}

/** ภาษีขายเกิดทันทีเฉพาะเมื่อคู่บัญชีของขั้นนั้นบอกไว้ งานบริการเงินเชื่อพักภาษีไว้ก่อน */
function saleWhy(step: CaseStep): string {
  const lines = step.lines.perpetual ?? step.lines.periodic ?? [];
  const tax = lines.filter((line) => line.account.startsWith("ภาษีขาย"));
  if (tax.some((line) => line.account.includes("ยังไม่ถึงกำหนด"))) return "ขายแล้ว ยอดขายจึงเกิดขึ้น แต่ภาษีขายพักไว้ก่อนจนกว่าจะได้รับเงิน";
  return lines.length && !tax.length ? "ขายแล้ว ยอดขายจึงเกิดขึ้น บิลนี้ไม่มีภาษีขาย" : "ขายแล้ว ยอดขายและภาษีขายจึงเกิดขึ้น";
}

/** บัญชีเดียวกันอยู่ฝั่งเดียวกันได้หลายบรรทัด จึงใส่ลำดับในกุญแจ */
const entry = (lines: Line[]): GlLine[] => lines.map((line, index) => {
  const twins = lines.slice(0, index).filter((other) => other.account === line.account && other.side === line.side).length;
  return { account: twins ? `${line.account}#${twins}` : line.account, side: line.side, amount: baht(line.amount) };
});
const accountsOf = (example: Example, mode: Mode): Flow["accounts"] => Object.fromEntries(example.steps.flatMap((step) => entry(step.lines[mode] ?? []))
  .map(({ account }) => [account, { name: account.replace(/#\d+$/, ""), normal: "Dr" as const }]));

const partyNames = (system: SystemId, id: string): Partial<Record<StationId, string>> => {
  if (id === "pu-11") return { supplier: "ผู้ให้บริการ" };
  if (id === "pu-15") return { supplier: "ผู้ขาย / ผู้ขนส่ง" };
  return system === "cs" || system === "tx" || system === "cl" || system === "gl" ? { supplier: "ผู้ขาย / ผู้รับเงิน", customer: "ลูกค้า / คู่ค้า" } : {};
};

function notes(lots: { quantity: number; trips: unknown[] }[], goods: { boxes: number }[], plans: Planned[], makers: Set<string>): string {
  const shrunk = lots.some((lot, index) => lot.quantity !== goods[index].boxes);
  const undone = plans.some(({ act }) => act.reversal && act.from !== undefined);
  return ["ตัวเลขเป็นตัวเลขสมมติ", ...(shrunk ? ["จำนวนกล่องในภาพย่อตามสัดส่วน"] : []),
    ...(makers.has("ของขาด / ของเกิน") ? ["ของที่ขาดหรือเกินแสดงเป็นการย้ายออกหรือเข้าคลัง"] : []),
    ...(undone ? ["ขั้นยกเลิก: ของและเงินที่ย้อนกลับในภาพ หมายถึงยอดในระบบถูกกลับ"] : [])].join(" · ");
}

/** ช่องยอดของงานซื้อที่รวมจากคู่บัญชี ให้เห็นภาษีและหนี้ที่พักรอ */
const FROM_ENTRIES: [label: string, column: string, hint: string, accounts: string[], outsider?: boolean][] = [
  ["มูลค่าสินค้า", "สินค้า", "สินค้าคงเหลือในบัญชี", ["สินค้าคงเหลือ"]],
  ["ซื้อสินค้าสุทธิ", "ซื้อสุทธิ", "ยอดซื้อสะสม รอคิดต้นทุนขายตอนปิดงวด", ["ซื้อสินค้า", "ซื้อสินค้า / เพิ่มหนี้ซื้อ", "ส่งคืนสินค้า / ลดมูลค่า", "ส่งคืนสินค้า / ลดหนี้ซื้อ"]],
  ["เงินมัดจำ / ล่วงหน้า", "มัดจำ", "จ่ายไว้ก่อน รอหักกับบิล", ["เงินมัดจำจ่ายล่วงหน้า", "เงินจ่ายล่วงหน้า"]],
  ["ภาษีซื้อรอใช้สิทธิ", "ภาษีรอ", "ยังใช้สิทธิไม่ได้จนกว่าจะครบเงื่อนไข", ["ภาษีซื้อยังไม่ถึงกำหนด"]],
  ["ภาษีซื้อ", "ภาษีซื้อ", "ใช้หักภาษีขายได้ นับเฉพาะกรณีนี้", ["ภาษีซื้อ"]],
  ["เจ้าหนี้รอบิล", "หนี้รอบิล", "ได้ของแล้ว แต่ยังไม่ได้ตั้งหนี้", ["เจ้าหนี้ยังไม่ถึงกำหนดตั้งหนี้"], true],
  ["ภาษีหัก ณ ที่จ่าย", "หัก ณ ที่จ่าย", "หักไว้แล้ว ต้องนำส่งสรรพากร", ["ภาษีหัก ณ ที่จ่ายรอนำส่ง"], true],
];
const ORDER = ["ค้างรับจากใบสั่งซื้อ", "สต็อก", "มูลค่าสินค้า", "ซื้อสินค้าสุทธิ", "เงินมัดจำ / ล่วงหน้า", "ภาษีซื้อรอใช้สิทธิ", "ภาษีซื้อ", "ฐานภาษีซื้อ", "เงินสด / ธนาคาร",
  "เจ้าหนี้รอบิล", "เจ้าหนี้", "ภาษีหัก ณ ที่จ่าย"];

function purchaseTiles(example: Example, mode: Mode, columns: Column[]): { tile: Tile; values: bigint[] }[] {
  const stock = columns.find(({ page }) => page === "สต็อก");
  return FROM_ENTRIES.flatMap(([label, column, hint, accounts, outsider]) => {
    if (columns.some(({ plan }) => plan.label === label)) return [];
    if (label === "มูลค่าสินค้า" && stock && stock.values[0] !== 0n) return [];
    const lines = example.steps.map((step) => (step.lines[mode] ?? []).filter((line) => accounts.includes(line.account)));
    if (lines.every((list) => list.length === 0)) return [];
    let total = 0n;
    const values = [0n, ...lines.map((list) => (total += list.reduce((sum, line) =>
      ((line.side === "Cr") === Boolean(outsider) ? sum + baht(line.amount) : sum - baht(line.amount)), 0n)))];
    // รวมแล้วติดลบแปลว่ามียอดยกมาที่กรณีไม่ได้บอก จึงไม่แสดง
    if (values.some((value) => value < 0n)) return [];
    const key = `gl-${column}`;
    return [{ tile: { label, hint, column, unit: "บาท", outsider, from: "accounting", source: { quantity: key } }, values }];
  });
}
