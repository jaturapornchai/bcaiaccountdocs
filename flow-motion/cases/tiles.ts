import type { StationId, Tile } from "../flows/types.ts";
import type { CaseTile } from "./read.ts";

/** คำอธิบายสั้นและจุดงานของยอดแต่ละช่อง ตรงข้อแรกใช้ข้อนั้น */
const MEANING: [pattern: RegExp, hint: string, from: StationId][] = [
  [/^ยังไม่อนุมัติ/, "ค้างในใบเสนอซื้อจนกว่าจะยกเลิก", "requester"],
  [/^ใบเสนอซื้อเหลือให้ดึง/, "ส่วนที่ยังไม่มีเอกสารอื่นดึงไปใช้", "requester"],
  [/^ค้างรับ/, "สั่งแล้วแต่ของยังไม่มา", "purchasing"],
  [/ค้างส่ง \(|^ยอดค้างส่ง|^ค้างส่ง/, "สั่งแล้วแต่ยังไม่ได้ส่งของ", "sales"],
  [/^ยอดจอง/, "กันไว้ให้ลูกค้าแล้ว", "sales"],
  [/^บัญชีสินค้าคงเหลือ เฉพาะแบบต่อเนื่อง/, "ยอดในบัญชีแยกประเภท มี 2 ตำแหน่งเสมอ", "accounting"],
  [/^ฐานภาษี(ซื้อ|ขาย)/, "ยอดก่อนภาษีที่เข้ารายงานภาษี", "accounting"],
  [/^ยอดขายก่อนภาษี/, "รายได้ที่ใช้คิดกำไร", "accounting"],
  [/^ทุนของที่ขาย/, "ทุนที่ตัดออกจากสต็อกการ์ด", "warehouse"],
  [/^จอแสดงเป็น/, "ปัดเพื่อแสดงเท่านั้น", "warehouse"],
  [/^ต้นทุนเฉลี่ยต่อชิ้น/, "มูลค่าสต็อกหารด้วยจำนวนที่เหลือ", "warehouse"],
  [/^มูลค่า(สต็อก|สินค้า|ล็อต|ค้าง|แบบ|คลัง|หน้าร้าน|ชิ้นส่วน|ใน| [กขค])/, "มูลค่าของที่มีในบัญชี", "warehouse"],
  [/^(สต็อก|สินค้า [กขค]|คลังใหญ่|หน้าร้าน|ล็อต|ของจริง|ของฝากขาย|พัดลม|รวมทั้งกิจการ)/, "จำนวนของที่มี", "warehouse"],
  [/^เงินสดย่อย/, "เงินที่เหลือในกล่องเงินสดย่อย", "finance"],
  [/^เงินสด/, "เงินสดที่กิจการมี", "finance"],
  [/^(เงินฝาก|บัญชีเงินฝาก|เงินโอนเข้า|เงินเข้าธนาคาร)/, "เงินในบัญชีธนาคาร", "finance"],
  [/^เช็ครับ|^เช็คนำฝาก|^เช็คคืน/, "เช็คที่ยังไม่กลายเป็นเงิน", "finance"],
  [/^เช็คจ่าย/, "เช็คที่ออกไปแล้ว", "finance"],
  [/^(บัตร|สลิป|e-Wallet|กระเป๋าเงิน|รับผ่าน QR)/, "รอเงินเข้าจากผู้ให้บริการ", "finance"],
  [/^ลูกหนี้/, "ยอดที่ลูกค้ายังไม่ได้จ่ายเรา", "accounting"],
  [/^เจ้าหนี้/, "ยอดที่เรายังไม่ได้จ่าย", "accounting"],
  [/^ภาษีขาย/, "ภาษีที่เก็บจากลูกค้า", "accounting"],
  [/^ภาษีซื้อ/, "ภาษีที่จ่ายให้ผู้ขาย", "accounting"],
  [/^ภาษีถูกหัก/, "ลูกค้าหักไว้แทนเรา", "accounting"],
  [/^ภาษี/, "ภาษีที่เกี่ยวกับกรณีนี้", "accounting"],
  [/^ค่าธรรมเนียม/, "เงินที่ธนาคารหัก", "accounting"],
  [/^(เงินมัดจำ|เงินรับล่วงหน้า)/, "เงินที่รับหรือจ่ายไว้ก่อน", "accounting"],
];
const OUTSIDER = /^(ลูกหนี้|เจ้าหนี้|ภาษีหัก ณ ที่จ่ายรอนำส่ง|หนี้รวม)/;
/** ชื่อหัวคอลัมน์สั้นๆ ในตารางยอดทุกขั้น */
const shorten = (label: string) => label
  .replace(/\(.*?\)/g, "").replace(/ (เมื่อ|ตาม|ในรายงาน|เฉพาะแบบ).*$/, "")
  .replace(/(ตามต้นทุน|ในบัญชีแยกประเภท|ในงบทดลอง|ค้างชำระ|ค้างรับ|ค้างจ่าย|รอเรียกเก็บ|รอตัดบัญชี|รอนำส่ง|คงเหลือ|สะสม|ธนาคาร|จากใบสั่งซื้อ)$/, "").replace(/ ?\/ ?$/, "")
  .replace(/^(สต็อก|มูลค่า|ยอดใน|ยอด)(?=.{8,})/, "").trim() || label;

export interface TilePlan { label: string; unit: string; money: boolean; hint: string; column: string; from: StationId; outsider: boolean; places?: number }
export function describeTile({ label, unit }: CaseTile, whole: boolean): TilePlan {
  const [, hint, from] = MEANING.find(([pattern]) => pattern.test(label)) ?? [null, "ดูว่าเปลี่ยนที่ขั้นไหน", "accounting" as const];
  // บางช่องของคู่มือไม่ได้ใส่หน่วยบาทไว้ แต่ชื่อบอกว่าเป็นยอดเงิน
  // จำนวนที่เป็นเศษของหน่วย เช่น 0.88 กล่อง ไม่ใช่เงิน
  const counted = /\((?!บาท)[^()]+\)$/.test(label);
  const money = unit === "บาท" || (!whole && !counted) || /^(เงิน|ภาษี|ค่าใช้จ่าย|เจ้าหนี้|ลูกหนี้)/.test(label);
  const count = money ? null : /^(.*?) ?\(([^()]+)\)$/.exec(label);
  return {
    label: count ? count[1] : label, unit: money ? "บาท" : count?.[2] ?? "", money, hint, from,
    column: shorten(label), outsider: OUTSIDER.test(label),
  };
}
export const asTile = ({ label, unit, hint, column, from, outsider, places }: TilePlan, key: string, stations: Set<StationId>): Tile => ({
  label, unit, hint, column, places, outsider: outsider || undefined, from: stations.has(from) ? from : "accounting", source: { quantity: key },
});

/** ช่องยอดที่เป็นจำนวนของจริงในคลัง */
export const isStock = (label: string) => /^(สต็อก(?!ใต้รหัส)|คลังใหญ่|สินค้า [กขค]|ล็อต|ของฝากขาย|พัดลมในระบบ|ของจริงในร้าน)/.test(label);
export const isCash = (label: string) => /^เงินสด(?!.*(ตามยอด|ที่ควร|ค้างส่ง|ขาด))/.test(label);
export const isBank = (label: string) => /^(เงินฝากธนาคาร|บัญชีเงินฝาก|เงินโอนเข้าธนาคาร|เงินเข้าธนาคาร)/.test(label);
