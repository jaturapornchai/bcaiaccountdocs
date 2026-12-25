import { baht } from "../lib/money.ts";
import type { Unit } from "./types.ts";

export type CostMethod = "average" | "fifo" | "lot" | "fefo" | "serial" | "standard";
/** หน่วยนับเดียว หรือซื้อเป็นกล่องแล้วขายเป็นโหลและซอง */
export type SampleId = "single" | "multi";
/** ลงบัญชีสินค้าต่อเนื่องทุกใบ หรือรอสรุปตอนสิ้นงวด */
export type Posting = "perpetual" | "periodic";

export interface Method {
  name: string; page: string;
  /** ความหมายของทุนตอนรับเข้า และตอนขาย */
  buying: string; selling: string;
}
export const METHODS: Record<CostMethod, Method> = {
  average: {
    name: "ถัวเฉลี่ย", page: "averagecost",
    buying: "รวมมูลค่ากับของเดิมแล้วหารจำนวนทั้งหมด ได้ทุนเฉลี่ยใหม่ที่ใช้กับของทุกชิ้นในคลัง",
    selling: "ทุกชิ้นใช้ทุนเฉลี่ยเดียวกัน หยิบกล่องไหนออกไปต้นทุนขายก็เท่ากัน",
  },
  fifo: {
    name: "FIFO เข้าก่อนออกก่อน", page: "fifo",
    buying: "เก็บทุนของรอบนี้แยกเป็นชั้น ชั้นที่เข้าก่อนจะถูกตัดก่อน",
    selling: "ตัดชั้นที่เข้าก่อนสุด ต้นทุนขายจึงเป็นราคาซื้อรอบแรก",
  },
  lot: {
    name: "ระบุล็อต", page: "customlotnumber",
    buying: "เก็บทุนแยกตามล็อต ตอนขายใช้ทุนของล็อตที่เลือกเท่านั้น",
    selling: "ใช้ทุนของล็อตที่เลือกในใบขาย ล็อตอื่นไม่ถูกแตะ",
  },
  fefo: {
    name: "FEFO หมดอายุก่อนออกก่อน", page: "fefo",
    buying: "เก็บทุนแยกตามล็อตพร้อมวันหมดอายุ ล็อตที่หมดอายุเร็วสุดจะถูกตัดก่อน",
    selling: "ล็อตที่หมดอายุเร็วสุดถูกตัดก่อน แม้จะซื้อเข้ามาทีหลัง",
  },
  serial: {
    name: "ระบุเลขเครื่อง (Serial)", page: "serial",
    buying: "เก็บทุนของแต่ละชิ้นตามเลข Serial ทุนติดไปกับชิ้นนั้นจนกว่าจะขาย",
    selling: "ใช้ทุนจริงของชิ้นที่ระบุเลข Serial ในใบขาย",
  },
  standard: {
    name: "ต้นทุนมาตรฐาน", page: "standardcost",
    buying: "ของเข้าคลังที่ราคามาตรฐานเสมอ ส่วนที่ซื้อจริงถูกหรือแพงกว่าคือผลต่างราคาซื้อ (PPV)",
    selling: "ต้นทุนขายใช้ราคามาตรฐานเท่ากันทุกชิ้น",
  },
};

/** หนึ่งบรรทัดในบิล จำนวนฐาน = จำนวนในบิล × ตัวตั้งของหน่วยนั้น */
interface Bill { date: string; qty: bigint; unit: string; per: bigint; price: bigint }
export interface Buy extends Bill {
  goods: string;
  /** จำนวนกล่องในภาพ */
  boxes: number;
  expire: string;
}
export interface Sale extends Bill {
  /** ชุดที่ถูกตัดทุนในแต่ละวิธี นับจากการซื้อครั้งแรก = 0 */
  from: Record<CostMethod, number>;
  /** ลังแบ่งขายในภาพ ถ้าไม่ใส่คือหยิบทั้งกล่องของชุดที่ถูกตัด */
  crate?: string;
}
/** ปิดงวดหลังซื้อครบ หลังขายครบ หรือทั้งสองช่วง แล้วแต่ว่าเอกสารข้ามเดือนหรือไม่ */
export interface Period {
  /** ปิดก่อนเริ่มขายหรือหลังขายครบ */
  after: "buying" | "selling";
  code: string; closed: string; reversed: string; name: string; next: string;
}
export interface Sample {
  name: string;
  /** หน่วยที่ใช้คิดต้นทุน */
  unit: Extract<Unit, "ชิ้น" | "ซอง">;
  standard: bigint;
  buys: Buy[];
  sales: Sale[];
  periods: Period[];
  names: (method: CostMethod) => string[];
  /** หัวข้อในหน้าคู่มือของวิธีนั้น */
  anchor: string;
  boxNote: string;
  example: string;
}

const piece = (goods: string, date: string, expire: string, price: string): Buy =>
  ({ goods, date, expire, boxes: 1, qty: 10n, unit: "ชิ้น", per: 1n, price: baht(price) });

export const SAMPLES: Record<SampleId, Sample> = {
  // costing/itemcalcindex.html หัวข้อเปรียบเทียบตัวอย่าง 6 วิธี
  single: {
    name: "หน่วยเดียว", unit: "ชิ้น", standard: baht("115.00"), anchor: "formula",
    boxNote: "1 กล่องในภาพแทน 10 ชิ้น",
    example: "ตัวเลขจากคู่มือเปรียบเทียบต้นทุน 6 วิธี ซื้อ 3 รอบรวม 30 ชิ้น 3,600.00 บาท แล้วขาย 10 ชิ้น",
    buys: [
      piece("lot1", "1/1/69", "31/12/70", "100.00"),
      piece("lot2", "5/1/69", "30/06/70", "120.00"),
      piece("lot3", "10/1/69", "31/03/70", "140.00"),
    ],
    sales: [{
      date: "ในเดือน ม.ค.", qty: 10n, unit: "ชิ้น", per: 1n, price: baht("180.00"),
      from: { average: 0, fifo: 0, lot: 1, fefo: 2, serial: 1, standard: 0 },
    }],
    periods: [{ after: "selling", code: "6901", closed: "31/01/69", reversed: "01/02/69", name: "ม.ค.", next: "ก.พ." }],
    names: () => ["L1", "L2", "L3"],
  },
  // costing/itemcalc*.html ตัวอย่างที่ 3 สี่รายการแรก
  multi: {
    name: "หลายหน่วย", unit: "ซอง", standard: baht("5.00"), anchor: "ex-3",
    boxNote: "1 กล่องในภาพคือ 1 กล่องจริง",
    example: "มาม่า 1 กล่อง = 60 ซอง, 1 โหล = 12 ซอง ใช้ 4 รายการแรกของตัวอย่างที่ 3 ในคู่มือ",
    buys: [
      { goods: "lot1", date: "24/2/69", expire: "28/9/70", boxes: 2, qty: 2n, unit: "กล่อง", per: 60n, price: baht("300.00") },
      { goods: "lot2", date: "27/2/69", expire: "28/6/70", boxes: 1, qty: 1n, unit: "กล่อง", per: 60n, price: baht("330.00") },
    ],
    sales: [
      {
        date: "วันที่ 1/3/69", qty: 2n, unit: "โหล", per: 12n, price: baht("80.00"), crate: "crate1",
        from: { average: 0, fifo: 0, lot: 1, fefo: 1, serial: 0, standard: 0 },
      },
      {
        date: "วันที่ 5/3/69", qty: 6n, unit: "ซอง", per: 1n, price: baht("7.00"), crate: "crate2",
        from: { average: 0, fifo: 0, lot: 0, fefo: 1, serial: 0, standard: 0 },
      },
    ],
    periods: [
      { after: "buying", code: "2602", closed: "28/02/69", reversed: "01/03/69", name: "ก.พ.", next: "มี.ค." },
      { after: "selling", code: "2603", closed: "31/03/69", reversed: "01/04/69", name: "มี.ค.", next: "เม.ย." },
    ],
    names: (method) => {
      if (method === "lot" || method === "fefo") return ["LOT-01", "LOT-02"];
      return method === "serial" ? ["SN-A", "SN-B"] : ["ครั้งที่ 1", "ครั้งที่ 2"];
    },
  },
};
