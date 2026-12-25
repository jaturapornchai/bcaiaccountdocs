// ใจความสั้นของแต่ละขั้น อ่านฝั่งขวาแล้วรู้ว่าเอกสารนั้นทำอะไร จำนวนเท่าไร
import type { Flow } from "../flows/types.ts";
import type { Example } from "./read.ts";

const CHECK = "เทียบยอดบนจอกับรายการตรวจ";
const BUY = {
  pr: "ขอซื้อ 10 หน่วย", "pr-approve": "อนุมัติให้ซื้อ 10 หน่วย", po: "สั่งซื้อ 10 หน่วย หน่วยละ 1,000 บาท",
  "po-approve": "อนุมัติใบสั่งซื้อ 10 หน่วย 10,700 บาท", pay: "จ่ายผู้ขาย 10,700 บาท", check: CHECK,
};
const sell = (count: number, total: string) => ({
  quote: `เสนอราคา ${count} ชิ้น ชิ้นละ 150 บาท`, "quote-approve": `อนุมัติราคา ${count} ชิ้น ชิ้นละ 150 บาท`,
  order: `ลูกค้าสั่ง ${count} ชิ้น`, "order-approve": `อนุมัติใบสั่งขาย ${count} ชิ้น ${total} บาท`, check: CHECK,
});
const RETURN = { sale: "ขาย 2 ชิ้น ลด 5% รวมภาษี 304.95 บาท", return: "รับคืน 1 ชิ้น ลดหนี้ 152.48 บาท", check: CHECK };
const LOTS = {
  buy1: "ซื้อ L1 10 ชิ้น ชิ้นละ 100 บาท", buy2: "ซื้อ L2 10 ชิ้น ชิ้นละ 120 บาท", buy3: "ซื้อ L3 10 ชิ้น ชิ้นละ 140 บาท",
  sell1: "ขาย 10 ชิ้น ชิ้นละ 180 บาท", compare: "เทียบต้นทุนและกำไรของ 6 วิธี",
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

export const ownerFacts = ({ id, steps }: Flow): string[] => {
  const facts = OWNER_FACTS[id.split("-").slice(0, 2).join("-")] ?? {};
  return steps.map((step) => facts[step.id] ?? "");
};

/** ขั้นสุดท้ายของทุกกรณีคือขั้นตรวจผลที่ build.ts เติมให้ */
export const caseFacts = ({ steps }: Example): string[] => [...steps.map(({ says }) => says), CHECK];
