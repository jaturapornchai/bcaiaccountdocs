export type StationId =
  | "requester" | "approver" | "purchasing" | "supplier" | "sales" | "customer"
  | "warehouse" | "accounting" | "finance"
  // จุดที่ใช้เฉพาะฉากของกรณีใช้งาน (cases/)
  | "bank" | "revenue" | "maker" | "branch";

export interface Station {
  id: StationId;
  name: string;
  /** ตำแหน่งบนพื้น: x ซ้ายไปขวา, z หลังมาหน้า */
  x: number;
  z: number;
  kind: "desk" | "factory" | "shop" | "warehouse" | "ledger" | "safe";
  color: string;
  /** หน้าที่ของจุดนี้ ถ้าต่างจากคำอธิบายกลาง */
  role?: string;
  /** อาคารที่เป็นหน่วยงานในกิจการเอง เช่น ฝ่ายผลิต ไม่ใช่คนนอก */
  inside?: boolean;
  /** ไม่มีรถวิ่งไปจุดนี้ เช่น ธนาคาร จึงไม่มีถนน */
  noRoad?: boolean;
}

/** "screen" คือจอแขวนที่ลงมาตอนตรวจความเชื่อมโยง ตัวเอกสารยังอยู่บนโต๊ะเดิม */
export type Place = StationId | "screen";

export interface PropDef {
  id: string;
  kind: "paper" | "coins";
  /** จุดที่ของชิ้นนี้อยู่ก่อนขยับครั้งแรก เอกสารที่ไม่ใส่จะพิมพ์ออกที่ปลายทางของการขยับครั้งแรก */
  origin?: StationId;
  title: string;
  code: string;
  color: string;
  /** ระยะวางบนโต๊ะ ไม่ให้เอกสารซ้อนกัน */
  slot: number;
  /** ลำดับซ้อนเมื่อใช้แท่นเดียวกับใบก่อนหน้า 0 = ใบหลังสุด */
  stack?: number;
}

/** สินค้าหนึ่งชุดที่เดินทางด้วยกันเสมอ */
export interface GoodsDef {
  id: string;
  origin: StationId;
  boxes: number;
  /** ช่องแรกของชุดนี้ที่หน้าผู้ขายหรือลูกค้า และบนชั้นในคลัง */
  yard: number;
  shelf: number;
  /** ป้ายบนกล่องตอนเริ่ม บรรทัดแรกคือชื่อ บรรทัดสองคือค่า */
  tag?: [string, string];
  /** แกะจากกล่องใหญ่มาบรรจุตอนส่ง ก่อนถึงขั้นนั้นจึงยังไม่มีกล่องนี้ */
  packed?: boolean;
}

export interface Move {
  prop: string;
  to: Place;
  /** เฉพาะเงิน: ออกจากจุดนี้ ถ้าไม่ใส่คือจุดเริ่มต้นของเงิน */
  from?: StationId;
  /** วินาทีนับจากเริ่มขั้น */
  start: number;
  duration: number;
}

export interface Stamp {
  prop: string;
  at: number;
}

export interface Account {
  name: string;
  code?: string;
  /** ฝั่งที่ทำให้ยอดเพิ่ม */
  normal: "Dr" | "Cr";
}

export interface GlLine {
  account: string;
  side: "Dr" | "Cr";
  amount: bigint;
}

export type Unit = "หน่วย" | "ชิ้น" | "ซอง" | "บาท" | "บาทต่อชิ้น" | "บาทต่อหน่วย" | "บาทต่อซอง" | (string & {});

/** หนึ่งบรรทัดของวิธีคำนวณ สร้างด้วย calc() ใน lib/calc.ts เพื่อให้ผลตรงกับสูตรเสมอ */
export interface Calc {
  label: string;
  formula: string;
  result: bigint;
  unit: Unit;
  /** ชื่อช่องยอดที่ผลนี้ไปลง */
  tile?: string;
  /** ค่าก่อนปัดเป็นสตางค์ ถ้ามีเศษ หารไม่ลงตัวลงท้ายด้วย … */
  before?: string;
}

export interface Comparison {
  head: string[];
  rows: { name: string; cells: string[]; current: boolean }[];
}

export interface Tile {
  label: string;
  hint: string;
  /** ชื่อหัวคอลัมน์ในตารางยอดทุกขั้น ถ้าไม่ใส่ จะไม่อยู่ในตาราง */
  column?: string;
  unit: Unit;
  /** ทศนิยมของยอดเงินที่ละเอียดกว่าสตางค์ เช่น 4 ตำแหน่ง ค่าที่เก็บคูณ 10 ยกกำลังจำนวนนี้ */
  places?: number;
  /** ยอดที่ค้างกับคนนอกกิจการ แสดงแยกจากยอดในกิจการ */
  outsider?: boolean;
  /** จุดงานที่ทำให้ยอดนี้เปลี่ยน ตัวเลขจะลอยออกจากจุดนี้ไปหาช่องยอด */
  from: StationId;
  /** จำนวนสินค้าอ่านจาก quantity ส่วนยอดเงินอ่านจากคู่บัญชี: รวมยอดบัญชีใน plus หักบัญชีใน minus */
  source: { quantity: string } | { plus?: string[]; minus?: string[] };
}

export interface DocResult {
  /** กระดาษในฉาก งานที่ดูเฉพาะสินค้าไม่มี */
  prop?: string;
  /** รหัสเอกสาร trans_flag */
  flag: number;
}

export interface Step {
  id: string;
  title: string;
  menu?: string;
  what: string;
  why: string;
  /** ลิงก์หัวข้อในคู่มือ นับจากหน้า /flow-motion/ */
  manual: string;
  focus: StationId[];
  moves: Move[];
  stamps?: Stamp[];
  quantity?: Record<string, bigint>;
  doc?: DocResult;
  gl?: GlLine[];
  /** วิธีคำนวณของขั้นนี้ เผยทีละบรรทัดก่อนยอดเปลี่ยน */
  calc?: Calc[];
  /** ป้ายบนกล่องหลังจบขั้นนี้ ชุดที่ไม่ระบุใช้ป้ายเดิม */
  tags?: Record<string, [string, string]>;
  checks?: string[];
  compare?: Comparison;
}

export interface Flow {
  id: string;
  title: string;
  /** หน้าคู่มือของงานนี้ */
  guide: { href: string; text: string };
  example: string;
  /** จำนวนตั้งต้นก่อนเริ่มงาน */
  opening?: Record<string, bigint>;
  stations: Station[];
  props: PropDef[];
  goods: GoodsDef[];
  accounts: Record<string, Account>;
  tiles: Tile[];
  steps: Step[];
}
