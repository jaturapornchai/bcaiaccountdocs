// ใจความสั้นของแต่ละขั้น อ่านฝั่งขวาแล้วรู้ว่าเอกสารนั้นทำอะไร จำนวนเท่าไร
import type { Flow, Step } from "../flows/types.ts";
import type { Example } from "./read.ts";

const CHECK = "เทียบยอดบนจอกับรายการตรวจ";
const IF_USED = "(ถ้าใช้การอนุมัติ)";
const BUY = {
  pr: "ขอซื้อ 10 หน่วย", "pr-approve": `อนุมัติซื้อ 10 หน่วย ${IF_USED}`, po: "สั่งซื้อ 10 หน่วย หน่วยละ 1,000 บาท",
  "po-approve": `อนุมัติสั่งซื้อ 10,700 บาท ${IF_USED}`, pay: "จ่ายผู้ขาย 10,700 บาท", check: CHECK,
};
const sell = (count: number, total: string) => ({
  quote: `เสนอราคา ${count} ชิ้น ชิ้นละ 150 บาท`, "quote-approve": `อนุมัติราคา ${count} ชิ้น ${IF_USED}`,
  order: `ลูกค้าสั่ง ${count} ชิ้น`, "order-approve": `อนุมัติสั่งขาย ${total} บาท ${IF_USED}`, check: CHECK,
});
const RETURN = { sale: "ขาย 2 ชิ้น ลด 5% รวมภาษี 304.95 บาท", return: "รับคืน 1 ชิ้น ลดหนี้ 152.48 บาท", check: CHECK };
const LOTS = {
  buy1: "ซื้อ L1 10 ชิ้น ชิ้นละ 100 บาท", buy2: "ซื้อ L2 10 ชิ้น ชิ้นละ 120 บาท", buy3: "ซื้อ L3 10 ชิ้น ชิ้นละ 140 บาท",
  sell1: "ขาย 10 ชิ้น ชิ้นละ 180 บาท", close1: "ปิดต้นทุนขายเดือน ม.ค.", reverse1: "กลับรายการต้นเดือน ก.พ.",
  compare: "เทียบต้นทุนและกำไรของ 6 วิธี",
};

/** ฉากของเจ้าของคู่มือที่กรณีใช้งานหยิบมาใช้ แยกตามฉากและรหัสขั้น */
export const OWNER_FACTS: Record<string, Record<string, string>> = {
  "purchase-together": { ...BUY, receive: "รับของ 10 หน่วย ตั้งหนี้ 10,700 บาท" },
  "purchase-cash": { ...BUY, receive: "รับของ 10 หน่วย จ่ายสด 10,700 บาท" },
  "purchase-goodsFirst": { ...BUY, receive: "รับของ 10 หน่วย บิลยังไม่มา", bill: "บิลมาแล้ว ตั้งหนี้ 10,700 บาท" },
  "purchase-noInvoice": { ...BUY, po: "สั่งซื้อ 10 หน่วย รวมภาษี 10,700 บาท", receive: "รับของ 10 หน่วย ใบกำกับยังไม่มา", "tax-invoice": "ได้ใบกำกับ ภาษี 700 บาทใช้สิทธิได้" },
  "sales-billed": { ...sell(2, "321"), sale: "ขาย 2 ชิ้น รวมภาษี 321 บาท", billing: "วางบิล 321 บาท", receive: "รับเงิน 321 บาท" },
  "sales-cash": { ...sell(1, "160.50"), sale: "ขาย 1 ชิ้น รับเงินสด 160.50 บาท" },
  "sales-return": RETURN,
  "sales-debit": { ...RETURN, debit: "เพิ่มหนี้ส่วนต่างราคา 20.33 บาท" },
  ...Object.fromEntries(["average", "fifo", "lot", "fefo", "serial", "standard"].map((way) => [`cost-${way}`, LOTS])),
};

/** การอนุมัติเป็นตัวเลือกของบริษัท ปกติดึงเอกสารไปใช้ต่อได้เลย จึงบอกค่าปกติก่อน แล้วค่อยบอกผลเมื่อเปิดตัวเลือก */
const approval = (next: string, option: string) =>
  `ปกติ${next}ได้เลยโดยไม่ต้องอนุมัติ ถ้าบริษัทเปิดตัวเลือก “${option}” จึงต้องอนุมัติก่อน`;
const WORDS: Record<string, Partial<Pick<Step, "what" | "why">>> = {
  "pr-approve": {
    what: "ผู้มีสิทธิ์ตรวจจำนวนและราคา แล้วกดอนุมัติ",
    why: approval("ดึงใบเสนอซื้อไปสั่งซื้อ", "อ้างอิงเอกสารเสนอซื้อที่อนุมัติแล้วเท่านั้น"),
  },
  "po-approve": { why: approval("ดึงใบสั่งซื้อไปรับสินค้า", "อ้างอิงเอกสารสั่งซื้อที่อนุมัติแล้วเท่านั้น") },
  "order-approve": {
    what: "ผู้อนุมัติตรวจวงเงินและจำนวนสินค้า แล้วกดบันทึกอนุมัติ",
    why: approval("ดึงใบสั่งขายไปเปิดบิล", "เปิดใช้ระบบอ้างอิงใบสั่งขายที่อนุมัติแล้วเท่านั้น"),
  },
};
/** ฉากของเจ้าของในหน้ากรณีใช้งาน ใช้คำอธิบายขั้นอนุมัติของเรา ตัวเลขและภาพเหมือนเดิม */
export const retell = (flow: Flow): Flow => ({ ...flow, steps: flow.steps.map((step) => ({ ...step, ...WORDS[step.id] })) });

export const CHECK_FACT = CHECK;
export const ownerFacts = ({ id, steps }: Flow): string[] => {
  const facts = OWNER_FACTS[id.split("-").slice(0, 2).join("-")] ?? {};
  return steps.map((step) => facts[step.id] ?? "");
};

/** ขั้นสุดท้ายของทุกกรณีคือขั้นตรวจผลที่ build.ts เติมให้ */
export const caseFacts = ({ steps }: Example): string[] => [...steps.map(({ says }) => says), CHECK];
