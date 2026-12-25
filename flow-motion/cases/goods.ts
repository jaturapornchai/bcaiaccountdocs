import { goodsTrips } from "../lib/motion.ts";
import type { Flow, GoodsDef, StationId, Step } from "../flows/types.ts";

/** ของชุดหนึ่งที่เดินทางด้วยกันทุกเที่ยว */
export interface Lot { quantity: number; unit: string; origin: StationId; name: string; trips: { step: number; to: StationId; tag: string }[] }

/** สินค้าหนึ่งตัวและความเคลื่อนไหวในแต่ละขั้น */
export interface Pool {
  unit: string;
  /** ชื่อสินค้าบนป้าย ถ้ากรณีมีสินค้าตัวเดียวให้ว่างไว้ ป้ายจะใช้ชื่อขั้นที่รับเข้า */
  product: string;
  warehouse: number;
  branch: number;
  events: { step: number; warehouse: number; branch: number; other: StationId; restores: boolean; inbound: string; outbound: string }[];
  /** สั่งแล้วแต่ยังไม่มา วางรออยู่ที่ผู้ขาย */
  waiting?: number;
}

/** ชั้นในคลังมี 10 ช่อง ของมากกว่านี้ย่อลงตามสัดส่วน */
const SHELF_ROOM = 10;
const place = (lot: Lot) => lot.trips.at(-1)?.to ?? lot.origin;

/** แบ่งของเป็นชุดตามการรับ การจ่าย และการคืนที่เกิดจริงในกรณี */
export function planLots(pool: Pool): Lot[] {
  const { unit, product } = pool;
  const lots: Lot[] = [];
  const stay = (quantity: number, origin: StationId, name: string) => {
    if (quantity > 0) lots.push({ quantity, unit, origin, name: product || name, trips: [] });
  };
  /** ย้ายของที่อยู่ from จำนวนเท่าที่มี คืนจำนวนที่ยังขาด */
  const move = (amount: number, step: number, from: StationId, to: StationId, tag: string, ready: (lot: Lot) => boolean = () => true) => {
    let left = amount;
    // หยิบชุดที่เพิ่งขยับก่อน การยกเลิกหรือคืนจึงได้ของชุดเดิมกลับมา
    const recent = (lot: Lot) => lot.trips.at(-1)?.step ?? -1;
    const queue = lots.filter((item) => place(item) === from && ready(item)).reverse().sort((a, b) => recent(b) - recent(a));
    for (const lot of queue) {
      if (left === 0) break;
      if (lot.quantity > left) {
        lots.splice(lots.indexOf(lot), 0, { ...lot, quantity: lot.quantity - left, trips: [...lot.trips] });
        lot.quantity = left;
      }
      left -= lot.quantity;
      lot.trips.push({ step, to, tag: product || tag || lot.name });
    }
    return left;
  };
  stay(pool.warehouse, "warehouse", "ของเดิม");
  stay(pool.branch, "branch", "ของเดิม");
  for (const { step, warehouse, branch, other, restores, inbound, outbound } of pool.events) {
    if (branch && warehouse === -branch) {
      const [from, to]: StationId[] = branch > 0 ? ["warehouse", "branch"] : ["branch", "warehouse"];
      move(Math.abs(branch), step, from, to, "");
      continue;
    }
    if (warehouse < 0) move(-warehouse, step, "warehouse", other, outbound);
    if (warehouse > 0) {
      const back = restores ? move(warehouse, step, other, "warehouse", "", (lot) => lot.trips.length > 0) : warehouse;
      if (back > 0) lots.push({ quantity: back, unit, origin: other, name: product || inbound, trips: [{ step, to: "warehouse", tag: product || inbound }] });
    }
  }
  stay(pool.waiting ?? 0, "supplier", "ยังไม่ส่งมา");
  return lots;
}

function boxCounts(lots: Lot[]): number[] {
  const total = lots.reduce((sum, lot) => sum + lot.quantity, 0);
  if (total <= SHELF_ROOM) return lots.map((lot) => lot.quantity);
  const counts = lots.map((lot) => Math.max(1, Math.round((lot.quantity * SHELF_ROOM) / total)));
  while (counts.reduce((sum, count) => sum + count, 0) > SHELF_ROOM && Math.max(...counts) > 1) counts[counts.indexOf(Math.max(...counts))] -= 1;
  return counts;
}

export function goodsFrom(lots: Lot[]): GoodsDef[] {
  const counts = boxCounts(lots);
  const before = (index: number) => counts.slice(0, index).reduce((sum, count) => sum + count, 0);
  const all = before(counts.length);
  return lots.map((lot, index) => ({
    id: `lot${index}`, origin: lot.origin, boxes: counts[index],
    shelf: before(index), yard: all - before(index + 1), // ชุดที่ออกก่อนอยู่ใกล้รถ
    tag: [lot.name, `${lot.quantity} ${lot.unit}`],
  }));
}

/** ป้ายบนกล่องที่เปลี่ยนหลังจบขั้น */
export const tagsAfter = (lots: Lot[], step: number): Step["tags"] => Object.fromEntries(lots.flatMap((lot, index) => lot.trips
  .filter((trip) => trip.step === step)
  .map((trip): [string, [string, string]] => [`lot${index}`, [trip.tag, `${lot.quantity} ${lot.unit}`]])));

/** เวลาที่รถวิ่งมีของ ให้พอดีตา ไม่ขึ้นกับจำนวนกล่อง */
export const DRIVE = 4;
/** ตั้งเวลาเที่ยวรถให้พอดีกับจำนวนกล่อง แล้วเลื่อนเอกสารและเงินของขั้นนั้นตามหลัง */
export function timeTrips(flow: Flow): Flow {
  const ids = new Set(flow.goods.map((goods) => goods.id));
  const steps = flow.steps.map((step) => ({ ...step, moves: step.moves.map((move) => ({ ...move })) }));
  for (const trip of goodsTrips({ ...flow })) {
    const step = steps[trip.position - 1];
    const extra = DRIVE - trip.drive;
    const wait = step.moves.find((move) => ids.has(move.prop))!.duration + extra - 1;
    for (const move of step.moves) {
      if (ids.has(move.prop)) move.duration += extra;
      else move.start += wait;
    }
    step.stamps = step.stamps?.map((stamp) => ({ ...stamp, at: stamp.at + wait }));
  }
  return { ...flow, steps };
}
