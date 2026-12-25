import type { Flow, Place, PropDef, Station } from "../flows/types.ts";
import type { Vec3 } from "./physics.ts";

// ขนาดและตำแหน่งเครื่องเรือน ใช้ทั้งตอนวาดและตอนคิดการเคลื่อนไหว ของทุกชิ้นจึงวางบนผิวจริง ไม่ลอยและไม่จม

export const BOX = { width: 0.58, height: 0.56 };
export const PAPER = { width: 1.02, height: 1.34, lean: -0.3 };
export const COIN = { radius: 0.24, thickness: 0.08, count: 9 };
export const DESK_TOP = 1.07;
/** โต๊ะด้านซ้ายของผู้ขายและลูกค้า วางเอกสารและกล่องเงิน */
export const COUNTER = { x: -3.05, z: 1.9, width: 3.5, height: 1, depth: 0.85 };
/** โต๊ะเอกสารหน้าคลัง */
export const LECTERN = { z: 1.9, width: 1.5, height: 0.8, depth: 0.7 };
/** ชั้นขั้นบันได: แถวหลังสูงกว่าแถวหน้า ของจึงลงจากด้านบนได้ทุกช่อง */
export const SHELF = { width: 4.1, depth: 0.8, pitch: 0.76, columns: 5, rows: [{ top: 1.25, z: -0.42 }, { top: 0.5, z: 0.42 }] };
export const PRINTER = { width: 1.25, height: 1, depth: 0.7 };
export const CASH_BOX = { width: 1.2, height: 0.42, depth: 0.8 };
export const SAFE = { x: 2.15, z: -0.35, width: 1.25, height: 1.5, depth: 1.05 };
/** รถวิ่งตรงหน้าอาคารของผู้ขายหรือลูกค้า away = ระยะจากอาคารถึงจุดจอดที่ไม่ชนตัวอาคาร */
export const TRUCK = { road: 0.05, bed: 0.7, wheel: 0.36, atWarehouse: 2.46, away: { factory: 2.7, shop: 3.4 } };
/** ระยะห่างของเอกสารที่ซ้อนในแท่นเดียวกัน */
const STACK_GAP = 0.05;

export function findStation(flow: Flow, id: Place): Station {
  const station = flow.stations.find((item) => item.id === id);
  if (!station) throw new Error(`ไม่มีจุดงาน ${id}`);
  return station;
}

export const outside = (station: Station) => station.kind === "factory" || station.kind === "shop";
/** กระดาษเอนพิงแท่น ขอบล่างแตะผิวโต๊ะพอดี */
const stood = (top: number) => top + (PAPER.height / 2) * Math.cos(PAPER.lean) + 0.01;

/** จุดวางเอกสารของแต่ละจุดงาน */
export function paperSpot(prop: PropDef, station: Station): Vec3 {
  const x = station.x;
  const z = station.z + (prop.stack ?? 0) * STACK_GAP;
  if (outside(station)) return [x + COUNTER.x - 0.55 + prop.slot, stood(COUNTER.height), z + COUNTER.z];
  if (station.kind === "warehouse") return [x, stood(LECTERN.height), z + LECTERN.z];
  return [x + prop.slot, stood(DESK_TOP), z + 0.45];
}

/** กึ่งกลางเครื่องพิมพ์ของจุดงานที่ออกเอกสาร */
export function printerSpot(station: Station): Vec3 {
  const { x, z } = station;
  if (outside(station)) return [x + 3.3, PRINTER.height / 2, z + 1.4];
  if (station.kind === "warehouse") return [x + 1.8, PRINTER.height / 2, z + LECTERN.z];
  return [x - 2.25, PRINTER.height / 2, z + 0.2];
}

/** กึ่งกลางปากกล่องเงิน */
export function cashSpot(station: Station): Vec3 {
  const { x, z } = station;
  if (outside(station)) return [x + COUNTER.x + 1.1, COUNTER.height + CASH_BOX.height, z + COUNTER.z];
  return [x + SAFE.x, SAFE.height + CASH_BOX.height, z + SAFE.z];
}

/** ช่องวางกล่อง เรียงตามลำดับที่วางก่อน: ไกลจากรถและชั้นล่างก่อน จึงหยิบย้อนลำดับได้โดยไม่ชนกัน */
export function goodsSpot(station: Station, order: number): Vec3 {
  const half = BOX.height / 2;
  if (station.kind === "warehouse") {
    const row = SHELF.rows[order % 2];
    const column = SHELF.columns - 1 - Math.floor(order / 2);
    return [station.x + (column - (SHELF.columns - 1) / 2) * SHELF.pitch, row.top + half, station.z + row.z];
  }
  const inLayer = order % 6;
  // ผู้ขายส่งของออกจึงหยิบแถวใกล้รถก่อน ลูกค้ารับของจึงวางแถวใกล้รถก่อน
  const nearRow = station.kind === "factory" ? 1 : 0;
  return [
    station.x + 2.65 - Math.floor(inLayer / 2) * 0.65,
    half + Math.floor(order / 6) * BOX.height,
    station.z + 2.6 + (inLayer % 2 === nearRow ? 0 : 0.65),
  ];
}

/** ลำดับช่องบนกระบะแต่ละชั้น จัดให้กล่องที่กำลังลอยไม่เฉี่ยวกล่องที่วางแล้ว */
const BED_ORDER = [0, 3, 1, 2, 4, 5];

/** ช่องบนกระบะนับจากกลางรถ facing = ทิศหัวรถ (1 หันหาผู้ชม, -1 หันไปด้านหลัง) */
export function bedSpot(order: number, facing: number): Vec3 {
  const inLayer = order < 6 ? BED_ORDER[order] : order % 6;
  return [
    inLayer < 3 ? -0.31 : 0.31,
    TRUCK.bed + BOX.height * (0.5 + Math.floor(order / 6)),
    facing * (-1 + (inLayer % 3) * 0.62),
  ];
}

/** ทุกจุดที่มีเอกสารมาวางในงานนี้ ใช้วาดแท่นรับเอกสาร */
export function paperRests(flow: Flow): Vec3[] {
  const spots = new Map<string, Vec3>();
  for (const move of flow.steps.flatMap((step) => step.moves)) {
    const prop = flow.props.find((item) => item.id === move.prop);
    if (prop?.kind !== "paper" || move.to === "screen") continue;
    const spot = paperSpot({ ...prop, stack: 0 }, findStation(flow, move.to));
    spots.set(spot.join(), spot);
  }
  return [...spots.values()];
}

/** จุดงานที่ออกเอกสารใหม่ในงานนี้ จึงมีเครื่องพิมพ์ */
export function printerStations(flow: Flow): Station[] {
  const ids = flow.props.filter((prop) => prop.kind === "paper").flatMap((prop) => {
    const first = flow.steps.flatMap((step) => step.moves).find((move) => move.prop === prop.id);
    return prop.origin ?? first?.to ?? [];
  });
  return flow.stations.filter((station) => ids.includes(station.id));
}

/** จุดงานที่เงินออกและเงินเข้า */
export function cashStations(flow: Flow): Station[] {
  const coins = flow.props.find((prop) => prop.kind === "coins");
  const moves = flow.steps.flatMap((step) => step.moves).filter((item) => item.prop === coins?.id);
  const ids = moves.flatMap((move) => [move.from ?? coins?.origin, move.to]);
  return flow.stations.filter((station) => ids.includes(station.id));
}
