import type { Flow, GoodsDef, Move, Place, PropDef, Station, Step } from "../flows/types.ts";
import {
  bedSpot, cashSpot, COIN, DESK_TOP, findStation, goodsSpot, outside, PAPER, paperSpot, PRINTER, printerSpot, TRUCK,
} from "./layout.ts";
import { bounce, carry, clamp01, mix, mix3, ride, swing, thrown } from "./physics.ts";
import type { Vec3 } from "./physics.ts";

export interface Pose { position: Vec3; rotation: Vec3 }

/** เวลาที่กระดาษเลื่อนออกจากเครื่องพิมพ์ */
const PRINT = 0.5;
const PAPER_DRAG = 0.9;
/** เว้นจังหวะระหว่างกล่องแต่ละใบ ของเยอะต้องยกถี่กว่า */
const boxGap = (count: number) => (count > 6 ? 0.285 : 0.46);
/** เวลาที่รถเปล่าวิ่งกลับไปรับของ */
const EMPTY_RIDE = 3.5;
const COIN_FLIGHT = 1.6;
export const SCREEN = { drop: 6.5, time: 2.1 };
const STAMP = { reach: 0.34, press: 0.08, back: 0.5 };
/** กลางรอยประทับบนแผ่นกระดาษ */
export const SEAL: Vec3 = [0.2, -0.36, 0.035];

/** เวลาที่ภาพของขั้นนี้เล่นจบ ผลลัพธ์จะเริ่มเผยต่อจากนี้ */
export function stepLength(step: Step): number {
  return Math.max(0, ...step.moves.map((move) => move.start + move.duration)) + 0.15;
}

interface Located { move: Move; from: Place | undefined; elapsed: number }

/** การขยับล่าสุดของชิ้นนี้ เมื่ออยู่ที่ขั้น position และผ่านไป time วินาที */
function lastMove(flow: Flow, prop: PropDef, position: number, time: number): Located | null {
  let place: Place | undefined;
  let found: Located | null = null;
  flow.steps.slice(0, position).forEach((step, index) => {
    const elapsed = index === position - 1 ? time : Infinity;
    for (const move of step.moves) {
      if (move.prop !== prop.id || move.to === "screen" || elapsed < move.start) continue;
      found = { move, from: place, elapsed: elapsed - move.start };
      place = move.to;
    }
  });
  return found;
}

interface Flight { start: Vec3; end: Vec3; wait: number; time: number; upright: boolean }

/** เที่ยวบินของเอกสาร ใบใหม่ต้องออกจากเครื่องพิมพ์ก่อน */
function paperFlight(flow: Flow, prop: PropDef, { move, from }: Located): Flight {
  const end = paperSpot(prop, findStation(flow, move.to));
  if (from !== undefined) {
    return { start: paperSpot(prop, findStation(flow, from)), end, wait: 0, time: move.duration, upright: false };
  }
  const [x, , z] = printerSpot(findStation(flow, prop.origin ?? move.to));
  const start: Vec3 = [x, PRINTER.height + PAPER.height / 2 + 0.02, z];
  return { start, end, wait: PRINT, time: move.duration - PRINT, upright: true };
}

/** แผ่นกระดาษเอนตามแรงต้านอากาศ: ด้านบนตามหลังทิศที่ไป */
const lag = (speed: number) => 0.45 * Math.tanh(speed * 0.08);

export function paperPose(flow: Flow, prop: PropDef, position: number, time: number): Pose | null {
  const located = lastMove(flow, prop, position, time);
  if (!located) return null;
  const { start, end, wait, time: flight, upright } = paperFlight(flow, prop, located);
  const air = located.elapsed - wait;
  if (air < 0) {
    const out = located.elapsed / wait;
    return { position: [start[0], start[1] - (1 - out) * (PAPER.height + 0.04), start[2]], rotation: [0, 0, 0] };
  }
  const { position: point, velocity } = thrown(start, end, flight, Math.min(air, flight), PAPER_DRAG);
  const bend = Math.min(1, air / 0.25);
  const still = air - flight; // ถึงแท่นแล้วแกว่งนิดหนึ่งก่อนนิ่ง
  const settle = (tilt: number) => (still > 0 ? swing(tilt, still) : tilt * bend);
  const lean = upright ? PAPER.lean * clamp01(air / flight) : PAPER.lean;
  return {
    position: still >= 0 ? end : point,
    rotation: [lean - Math.abs(settle(lag(velocity[2]))), 0, settle(lag(velocity[0]))],
  };
}

/** เส้นทางของการขยับที่กำลังเกิด ใช้วาดรอยทาง */
export function activePath(flow: Flow, prop: PropDef, position: number, time: number) {
  const located = lastMove(flow, prop, position, time);
  if (!located) return null;
  const { start, end, wait, time: flight } = paperFlight(flow, prop, located);
  const t = (located.elapsed - wait) / flight;
  if (t < 0 || t > 1.25) return null;
  const at = (u: number): Vec3 => thrown(start, end, flight, u * flight, PAPER_DRAG).position;
  return { at, progress: clamp01(t), fade: 1 - clamp01((t - 1) / 0.25) };
}

/** กล่องหนึ่งใบ: อยู่ชุดไหน เป็นใบที่เท่าไรของชุด */
interface Box { goods: GoodsDef; offset: number }
export const goodsBoxes = (flow: Flow): Box[] =>
  flow.goods.flatMap((goods) => Array.from({ length: goods.boxes }, (_, offset) => ({ goods, offset })));

const boxSpot = ({ goods, offset }: Box, station: Station): Vec3 =>
  goodsSpot(station, (station.kind === "warehouse" ? goods.shelf : goods.yard) + offset);

/** เส้นทางของกล่องหนึ่งใบในเที่ยวนี้ bed นับจากกลางรถ */
interface BoxRoute { home: Vec3; bed: Vec3; end: Vec3; order: number }
/** รถหนึ่งเที่ยว: วิ่งเปล่าไปรับของถ้าจอดอยู่อีกฝั่ง ยกขึ้น ขับ แล้วยกลง */
export interface Trip {
  /** ขั้นที่ออกเดินทาง และวินาทีที่เริ่มในขั้นนั้น */
  position: number; start: number;
  truck: Station; facing: number;
  parkedZ: number; startZ: number; endZ: number;
  approach: number; load: number; drive: number;
  routes: Map<number, BoxRoute>;
}

const flightTime = (a: Vec3, b: Vec3) => 0.8 + 0.12 * Math.hypot(a[0] - b[0], a[2] - b[2]);
/** ของที่ขึ้นรถก่อนลงทีหลัง */
const unloadWait = (count: number, order: number) => (count - 1 - order) * boxGap(count);
const atZ = ([x, y, z]: Vec3, truckZ: number): Vec3 => [x, y, z + truckZ];

function planTrip(flow: Flow, position: number, move: Move, picked: Map<number, Box>, from: Station, parkedZ?: number): Trip {
  const to = findStation(flow, move.to);
  const truck = outside(from) ? from : to;
  const facing = truck.kind === "factory" ? 1 : -1;
  const away = truck.z + (truck.kind === "factory" ? TRUCK.away.factory : TRUCK.away.shop);
  const [startZ, endZ] = truck === from ? [away, TRUCK.atWarehouse] : [TRUCK.atWarehouse, away];
  const count = picked.size;
  const routes = new Map([...picked].map(([index, box], place) => {
    const order = count - 1 - place;
    const [x, y, z] = bedSpot(order, facing);
    return [index, {
      order, home: boxSpot(box, from), bed: [truck.x + x, TRUCK.road + y, z] as Vec3, end: boxSpot(box, to),
    }] as const;
  }));
  const parked = parkedZ ?? startZ;
  const approach = parked === startZ ? 0 : EMPTY_RIDE;
  const all = [...routes.values()];
  const load = Math.max(...all.map((box) => box.order * boxGap(count) + flightTime(box.home, atZ(box.bed, startZ)))) + 0.2;
  const unload = Math.max(...all.map((box) => unloadWait(count, box.order) + flightTime(atZ(box.bed, endZ), box.end)));
  return {
    position, start: move.start, truck, facing, parkedZ: parked, startZ, endZ, approach, load, routes,
    drive: move.duration - approach - load - unload,
  };
}

const plans = new WeakMap<Flow, Trip[]>();

/** แผนเดินรถทั้งงาน ของที่ออกจากที่เดียวกันในขั้นเดียวกันขึ้นรถคันเดียวกัน */
export function goodsTrips(flow: Flow): Trip[] {
  const saved = plans.get(flow);
  if (saved) return saved;
  const boxes = goodsBoxes(flow);
  const places = new Map<string, Place>(flow.goods.map((goods) => [goods.id, goods.origin]));
  const trips: Trip[] = [];
  flow.steps.forEach((step, index) => {
    const moves = step.moves.filter((move) => places.has(move.prop));
    if (!moves.length) return;
    const ids = moves.map((move) => move.prop);
    const picked = new Map([...boxes.entries()].filter(([, box]) => ids.includes(box.goods.id)));
    const from = findStation(flow, places.get(ids[0])!);
    const truck = outside(from) ? from.id : moves[0].to;
    const parked = trips.findLast((trip) => trip.truck.id === truck)?.endZ;
    trips.push(planTrip(flow, index + 1, moves[0], picked, from, parked));
    ids.forEach((id) => places.set(id, moves[0].to));
  });
  plans.set(flow, trips);
  return trips;
}

/** จุดที่มีรถประจำ */
export const truckStations = (flow: Flow): Station[] => [...new Set(goodsTrips(flow).map((trip) => trip.truck))];

/** เวลาที่ผ่านไปในเที่ยวนี้ ติดลบ = ยังไม่ออก */
function tripTime(trip: Trip, position: number, time: number): number {
  if (trip.position > position) return -Infinity;
  return trip.position < position ? Infinity : time - trip.start;
}

export interface TruckPose { position: Vec3; facing: number; pitch: number; wheel: number }

/** รถจอดรออยู่ตั้งแต่ต้น ขับแล้วจอดที่ปลายทาง ไม่โผล่และไม่หายกลางฉาก */
export function truckPose(flow: Flow, truckId: string, position: number, time: number): TruckPose {
  const own = goodsTrips(flow).filter((trip) => trip.truck.id === truckId);
  const trip = own.findLast((item) => tripTime(item, position, time) >= 0) ?? own[0];
  const elapsed = tripTime(trip, position, time);
  const empty = ride(trip.startZ - trip.parkedZ, trip.approach || 1, elapsed);
  const loaded = ride(trip.endZ - trip.startZ, trip.drive, elapsed - trip.approach - trip.load);
  const z = trip.parkedZ + empty.travelled + loaded.travelled;
  return {
    position: [trip.truck.x, TRUCK.road, z],
    facing: trip.facing,
    pitch: -0.007 * (empty.acceleration + loaded.acceleration) * trip.facing, // ออกตัวหัวเชิด เบรกหัวทิ่ม
    wheel: ((z - own[0].parkedZ) * trip.facing) / TRUCK.wheel, // ล้อหมุนเท่าระยะที่วิ่ง ไม่ไถล
  };
}

function boxOnTruck(bed: Vec3, truck: TruckPose): Pose {
  // เอียงไปกับกระบะรอบเพลาล้อ
  const angle = truck.pitch * truck.facing;
  const y = bed[1] - TRUCK.wheel;
  const position: Vec3 = [
    bed[0],
    TRUCK.wheel + y * Math.cos(angle) - bed[2] * Math.sin(angle),
    truck.position[2] + y * Math.sin(angle) + bed[2] * Math.cos(angle),
  ];
  return { position, rotation: [angle, 0, 0] };
}

/** กล่องที่ถูกโยนไปวาง ตกถึงแล้วกระเด้งเล็กน้อยก่อนนิ่ง */
function tossed(start: Vec3, end: Vec3, time: number): Pose {
  const flight = flightTime(start, end);
  if (time <= flight) return { position: thrown(start, end, flight, Math.max(time, 0)).position, rotation: [0, 0, 0] };
  const landing = -thrown(start, end, flight, flight).velocity[1];
  return { position: [end[0], end[1] + bounce(landing, time - flight), end[2]], rotation: [0, 0, 0] };
}

export function goodsPose(flow: Flow, index: number, position: number, time: number): Pose {
  const trip = goodsTrips(flow).findLast((item) => item.routes.has(index) && tripTime(item, position, time) >= 0);
  if (!trip) {
    const box = goodsBoxes(flow)[index];
    return { position: boxSpot(box, findStation(flow, box.goods.origin)), rotation: [0, 0, 0] };
  }
  const { home, bed, end, order } = trip.routes.get(index)!;
  const elapsed = tripTime(trip, position, time) - trip.approach;
  const leave = trip.load + trip.drive + unloadWait(trip.routes.size, order);
  if (elapsed >= leave) return tossed(atZ(bed, trip.endZ), end, elapsed - leave);
  if (elapsed >= trip.load) return boxOnTruck(bed, truckPose(flow, trip.truck.id, position, time));
  return tossed(home, atZ(bed, trip.startZ), elapsed - order * boxGap(trip.routes.size));
}

const PACK = 0.5;
/** ขนาดกล่อง 0 = ยังไม่มีกล่องนี้ 1 = เต็มใบ */
export function goodsScale(flow: Flow, goods: GoodsDef, position: number, time: number): number {
  if (!goods.packed) return 1;
  const step = flow.steps.findIndex(({ moves }) => moves.some((move) => move.prop === goods.id)) + 1;
  if (step !== position) return position > step ? 1 : 0;
  return Math.min(Math.max(time, 0) / PACK, 1);
}

/** ป้ายบนกล่องชุดนี้หลังจบขั้นที่ position */
export function goodsTag(flow: Flow, goods: GoodsDef, position: number): [string, string] | undefined {
  return flow.steps.slice(0, position).findLast((step) => step.tags?.[goods.id])?.tags?.[goods.id] ?? goods.tag;
}

export function coinPose(flow: Flow, index: number, count: number, position: number, time: number): Pose | null {
  const coins = flow.props.find((prop) => prop.kind === "coins");
  const located = coins && lastMove(flow, coins, position, time);
  if (!coins?.origin || !located) return null;
  const { move, elapsed } = located;
  const air = elapsed - ((move.duration - COIN_FLIGHT) / (count - 1)) * index;
  if (air < 0 || air > COIN_FLIGHT) return null;
  // เริ่มและจบใต้ปากกล่องเงิน เหรียญจึงออกจากกล่องและตกลงกล่องจริง
  const inside = ([x, y, z]: Vec3): Vec3 => [x, y - COIN.radius - 0.06, z];
  // เงินไหลกลับมาที่เดิมได้ เช่น ผู้ขายคืนมัดจำ
  const start = inside(cashSpot(findStation(flow, move.from ?? coins.origin)));
  const end = inside(cashSpot(findStation(flow, move.to)));
  return { position: thrown(start, end, COIN_FLIGHT, air).position, rotation: [Math.PI / 2 + air * 9, 0, index * 0.7] };
}

export interface Happening {
  kind: "print" | "paper" | "box" | "drive" | "stamp" | "coin" | "screen";
  at: number;
  /** เฉพาะเหตุการณ์ที่กินเวลา */
  length?: number;
}

/** รถออกวิ่ง และกล่องแต่ละใบแตะกระบะหรือปลายทาง */
function tripHappenings({ start, approach, load, drive, startZ, endZ, routes }: Trip): Happening[] {
  const loading = start + approach;
  const arrived = loading + load + drive;
  const rides: Happening[] = [{ kind: "drive", at: loading + load, length: drive }];
  if (approach) rides.push({ kind: "drive", at: start, length: approach });
  return [...rides, ...[...routes.values()].flatMap(({ home, bed, end, order }): Happening[] => [
    { kind: "box", at: loading + order * boxGap(routes.size) + flightTime(home, atZ(bed, startZ)) },
    { kind: "box", at: arrived + unloadWait(routes.size, order) + flightTime(atZ(bed, endZ), end) },
  ])];
}

/** เหตุการณ์ที่เห็นในภาพของขั้นนี้ ใช้เวลาเดียวกับตำแหน่งของของแต่ละชิ้น */
export function happenings(flow: Flow, position: number): Happening[] {
  const step = flow.steps[position - 1];
  if (!step) return [];
  const list: Happening[] = (step.stamps ?? []).map(({ at }) => ({ kind: "stamp", at }));
  if (step.moves.some((move) => move.to === "screen")) list.push({ kind: "screen", at: 0, length: SCREEN.time });
  for (const move of step.moves) {
    const prop = flow.props.find((item) => item.id === move.prop);
    if (!prop || move.to === "screen") continue;
    if (prop.kind === "coins") {
      const gap = (move.duration - COIN_FLIGHT) / (COIN.count - 1);
      for (let index = 0; index < COIN.count; index += 1) list.push({ kind: "coin", at: move.start + gap * index + COIN_FLIGHT });
      continue;
    }
    const fresh = lastMove(flow, prop, position, move.start)?.from === undefined;
    if (fresh) list.push({ kind: "print", at: move.start });
    list.push({ kind: "paper", at: move.start + (fresh ? PRINT : 0) });
  }
  return [...list, ...goodsTrips(flow).filter((trip) => trip.position === position).flatMap(tripHappenings)];
}

/** เวลานับจากประทับตรา ติดลบหมายถึงยังไม่ถึงเวลา */
export function sinceStamp(flow: Flow, propId: string, position: number, time: number): number {
  let since = -Infinity;
  flow.steps.slice(0, position).forEach((step, index) => {
    const stamp = step.stamps?.find((item) => item.prop === propId);
    if (stamp) since = (index === position - 1 ? time : Infinity) - stamp.at;
  });
  return since;
}

/** ตรายางบนโต๊ะผู้อนุมัติ: หยิบไปกดบนเอกสารแล้ววางกลับที่เดิม */
export function stampPose(flow: Flow, position: number, time: number): Pose | null {
  const desk = flow.stations.find((station) => station.id === "approver");
  if (!desk) return null;
  const rest: Vec3 = [desk.x + 1.08, DESK_TOP, desk.z + 0.72];
  const stamp = flow.steps[position - 1]?.stamps?.[0];
  const prop = flow.props.find((item) => item.id === stamp?.prop);
  if (!stamp || !prop) return { position: rest, rotation: [0, 0, 0] };
  const since = time - stamp.at;
  const t = since < 0 ? carry(1 + since / STAMP.reach) : 1 - carry((since - STAMP.press) / STAMP.back);
  const [x, y, z] = paperSpot(prop, desk);
  const [cos, sin] = [Math.cos(PAPER.lean), Math.sin(PAPER.lean)];
  const seal: Vec3 = [x + SEAL[0], y + SEAL[1] * cos - SEAL[2] * sin, z + SEAL[1] * sin + SEAL[2] * cos];
  const point = mix3(rest, seal, t);
  const lift = Math.sin(Math.PI * t) * 0.45; // ยกออกหน้ากระดาษก่อนเข้ากดตรงๆ
  return {
    position: [point[0], point[1] + lift * 0.6, point[2] + lift],
    rotation: [mix(0, Math.PI / 2 + PAPER.lean, t), 0, 0],
  };
}

/** ความสูงที่จอแขวนยังลอยพ้นตำแหน่งดู 0 = ลงมาสุดแล้ว */
export function screenLift(flow: Flow, position: number, time: number): number {
  const showing = flow.steps[position - 1]?.moves.some((move) => move.to === "screen");
  return showing ? SCREEN.drop - ride(SCREEN.drop, SCREEN.time, time).travelled : SCREEN.drop;
}

/** ความสว่างของเอกสารใบนี้บนจอ 0 ถึง 1 */
export function cardLight(flow: Flow, propId: string, position: number, time: number): number {
  const move = flow.steps[position - 1]?.moves.find((item) => item.to === "screen" && item.prop === propId);
  return move ? clamp01((time - move.start) / move.duration) : 0;
}
