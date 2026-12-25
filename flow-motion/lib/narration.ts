import { GROUPS, JOBS, allFlows } from "../flows/cases.ts";
import type { StationId, Step, Tile } from "../flows/types.ts";

// เสียงบรรยายหนึ่งไฟล์ต่อหนึ่งประโยค ประโยคเดียวกันที่ใช้หลายแบบจึงใช้ไฟล์เดียวกัน

const DIGITS = ["", "หนึ่ง", "สอง", "สาม", "สี่", "ห้า", "หก", "เจ็ด", "แปด", "เก้า"];
const PLACES = ["", "สิบ", "ร้อย", "พัน", "หมื่น", "แสน"];
const MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const SHORT_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** จำนวนเต็มเป็นคำอ่าน เช่น 10700 → หนึ่งหมื่นเจ็ดร้อย */
export function thaiNumber(value: bigint): string {
  if (value === 0n) return "ศูนย์";
  if (value >= 1_000_000n) {
    const rest = value % 1_000_000n;
    return `${thaiNumber(value / 1_000_000n)}ล้าน${rest === 1n ? "เอ็ด" : rest ? thaiNumber(rest) : ""}`;
  }
  const digits = [...String(value)].map(Number);
  return digits.map((digit, index) => {
    const place = digits.length - 1 - index;
    if (digit === 0) return "";
    if (place === 0 && digit === 1 && digits.length > 1) return "เอ็ด";
    if (place === 1 && digit <= 2) return digit === 2 ? "ยี่สิบ" : "สิบ";
    return DIGITS[digit] + PLACES[place];
  }).join("");
}

const read = (digits: string) => thaiNumber(BigInt(digits.replaceAll(",", "")));

function readMoney(_: string, baht: string, satang: string): string {
  const part = satang === "00" ? "" : `${read(satang)}สตางค์`;
  return part && /^0+$/.test(baht) ? part : `${read(baht)}บาท${part}`;
}

/** เปลี่ยนข้อความบนจอเป็นคำที่อ่านออกเสียงได้ทุกตัว ตัวเลข เงิน และวันที่เป็นคำไทย */
export function spoken(text: string): string {
  const named = SHORT_MONTHS.reduce((line, short, index) => line.replaceAll(short, MONTHS[index]), text.replace(/\([^)]*\)/g, " "));
  return named
    .replace(/(?:วันที่ )?(\d{1,2})\/(\d{1,2})\/(\d{2})/g, (_, day, month, year) =>
      `วันที่ ${read(day)} ${MONTHS[Number(month) - 1]} ${read(`25${year}`)}`)
    .replace(/JVR-[A-Z0-9-]+/g, "กลับรายการ")
    .replace(/JV-[A-Z0-9-]+/g, "ปิดงวด")
    .replace(/\b[A-Z]+(?:-[A-Z0-9]+)+\b/g, " ")
    .replace(/\b([A-Z])(\d+)\b/g, (_, letter, digits) => `${letter} ${read(digits)}`)
    .replace(/ ?([\d,]*\d)\.(\d{2})(?:\s*บาท)?/g, readMoney)
    .replace(/ ?([\d,]*\d)%/g, (_, digits) => `${read(digits)}เปอร์เซ็นต์`)
    .replace(/ ?(\d[\d,]*)(?: (?=หน่วย|ชิ้น|ซอง|กล่อง|โหล|วิธี))?/g, (_, digits) => read(digits))
    .replace(/[/:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** ชื่อไฟล์จากคำอ่าน (FNV-1a 64 บิต) แก้ประโยคเมื่อใดชื่อไฟล์เปลี่ยนตาม จึงไม่มีเสียงเก่าพูดไม่ตรงกับจอ */
export function voiceFile(line: string): string {
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(spoken(line))) hash = ((hash ^ BigInt(byte)) * 0x100000001b3n) & 0xffffffffffffffffn;
  return hash.toString(16).padStart(16, "0");
}

/** หน้าที่ของแต่ละจุดงาน พูดเมื่อกดป้ายชื่อในภาพ */
export const ROLES: Partial<Record<StationId, string>> = {
  requester: "บอกว่าต้องการสินค้าอะไร จำนวนเท่าไร",
  approver: "ตรวจแล้วอนุมัติ ก่อนให้เอกสารเดินต่อ",
  purchasing: "เลือกผู้ขาย แล้วออกใบสั่งซื้อ",
  supplier: "คนนอกกิจการ ส่งของและส่งบิลมาให้เรา",
  sales: "เสนอราคา รับคำสั่งซื้อ และเปิดบิลขาย",
  customer: "คนนอกกิจการ รับของและจ่ายเงินให้เรา",
  warehouse: "รับของเข้า เก็บ และส่งของออก",
  accounting: "ตรวจบิลและลงบัญชี",
  finance: "จ่ายเงินและรับเงิน",
};

export const BUTTONS = { play: "เล่นต่อเนื่อง", pause: "หยุดเล่น", restart: "กลับไปเริ่มใหม่ตั้งแต่ต้น" };
export const stepLines = (step: Step) => [step.what, step.why];
export const tileLine = (tile: Tile) => `${tile.label} ${tile.hint}`;
export const stationLine = ({ id, name }: { id: StationId; name: string }) => `${name} ${ROLES[id] ?? ""}`;
export const optionLine = (label: string, text: string) => `${label} ${text}`;

/** ทุกประโยคที่หน้านี้พูดได้ ใช้ตอนสร้างไฟล์เสียง */
export function allLines(): string[] {
  const lines = [
    ...Object.values(BUTTONS),
    ...Object.values(JOBS).flatMap(({ name, label, kinds }) => [name, ...Object.values(kinds).map((text) => optionLine(label, text))]),
    ...Object.values(GROUPS).flatMap(({ label, options }) => options.map(({ text }) => optionLine(label, text))),
    ...allFlows.flatMap((flow) => [
      ...flow.stations.map(stationLine), ...flow.tiles.map(tileLine), ...flow.steps.flatMap(stepLines),
    ]),
  ];
  return [...new Map(lines.map((line) => [spoken(line), line])).values()];
}
