import type { UseCase } from "./read.ts";

/** ระบบทั้งหมด ลำดับเดียวกับเมนูกรณีใช้งานในคู่มือ รหัสคือตัวอักษรหน้ารหัสกรณี */
export const SYSTEMS = {
  pu: { page: "purchase", name: "จัดซื้อ", load: () => import("./data/purchase.json") },
  sa: { page: "sales", name: "ขาย", load: () => import("./data/sales.json") },
  pos: { page: "pos", name: "ขายหน้าร้าน (POS)", load: () => import("./data/pos.json") },
  ic: { page: "inventory", name: "คลังสินค้าและสต็อก", load: () => import("./data/inventory.json") },
  pd: { page: "production", name: "ผลิตและประกอบสินค้า", load: () => import("./data/production.json") },
  ap: { page: "ap", name: "เจ้าหนี้การค้า", load: () => import("./data/ap.json") },
  ar: { page: "ar", name: "ลูกหนี้การค้า", load: () => import("./data/ar.json") },
  cs: { page: "cash", name: "เงินสดและเงินสดย่อย", load: () => import("./data/cash.json") },
  bk: { page: "bank", name: "ธนาคารและเช็ค", load: () => import("./data/bank.json") },
  gl: { page: "gl", name: "บัญชีแยกประเภท (GL)", load: () => import("./data/gl.json") },
  tx: { page: "tax", name: "ภาษีมูลค่าเพิ่มและหัก ณ ที่จ่าย", load: () => import("./data/tax.json") },
  fa: { page: "asset", name: "สินทรัพย์ถาวร", load: () => import("./data/asset.json") },
  cl: { page: "closing", name: "ปิดงวดและปิดบัญชีสิ้นปี", load: () => import("./data/closing.json") },
  st: { page: "setup", name: "ตั้งค่าระบบและยอดยกมา", load: () => import("./data/setup.json") },
} as const;
export type SystemId = keyof typeof SYSTEMS;

/** รหัสท้าย URL เช่น #pu-05 หรือ #sa-08-2 (ตัวอย่างที่ 2) ถ้าไม่ใช่รหัสกรณีคืน null */
export function readCaseHash(hash: string): { system: SystemId; id: string; example: number } | null {
  const match = /^#(([a-z]+)-\d+)(?:-(\d+))?$/.exec(hash);
  if (!match || !Object.hasOwn(SYSTEMS, match[2])) return null;
  return { system: match[2] as SystemId, id: match[1], example: Number(match[3] ?? 1) };
}

const kept = new Map<SystemId, Promise<UseCase[]>>();
export function loadCases(system: SystemId): Promise<UseCase[]> {
  const cases = kept.get(system) ?? SYSTEMS[system].load().then((file) => file.default as unknown as UseCase[]);
  kept.set(system, cases);
  return cases;
}
