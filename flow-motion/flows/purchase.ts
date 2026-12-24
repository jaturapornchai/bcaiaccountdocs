import { calc, running } from "../lib/calc.ts";
import { baht, formatBaht } from "../lib/money.ts";
import { papersUsed, showOnScreen, stationsUsed, vatLines, zero } from "./shared.ts";
import type { Amount } from "./shared.ts";
import type { Calc, Flow, GoodsDef, PropDef, Station, Step, Tile } from "./types.ts";

export type PurchaseRoute = "together" | "goodsFirst" | "partial" | "noInvoice" | "cash";
export type Edition = "standard" | "pro";

// ตัวเลขจากคู่มือ flow/po.html: สั่งและรับ 10 หน่วย, ซื้อ 10,000.00 + VAT 700.00
// ทยอยรับ: รับ 4 เหลือ 6 ยกเลิก 2 เหลือ 4 ราคาหน่วยละ 1,000.00 มาจาก 10,000.00 ÷ 10
const ORDERED = 10n;
const CANCELLED = 2n;
const PRICE = baht("10000.00") / ORDERED;
const MANUAL = "../flow/po.html";

const amountOf = (quantity: bigint): Amount => {
  const base = PRICE * quantity;
  const vat = (base * 7n) / 100n;
  return { base, vat, total: base + vat };
};

const STATIONS: Station[] = [
  { id: "requester", name: "ผู้ขอซื้อ", x: -9.6, z: 2.4, kind: "desk", color: "#3b6ea8" },
  { id: "approver", name: "ผู้อนุมัติ", x: -6.6, z: -2, kind: "desk", color: "#2a7f5f" },
  { id: "purchasing", name: "ฝ่ายจัดซื้อ", x: -3.8, z: 2.4, kind: "desk", color: "#6d5bb5" },
  { id: "supplier", name: "ผู้ขาย", x: 0.6, z: -9.4, kind: "factory", color: "#8a6a3f" },
  { id: "warehouse", name: "คลังสินค้า", x: 4, z: 2.2, kind: "warehouse", color: "#0f766e" },
  { id: "accounting", name: "ฝ่ายบัญชี", x: 7.4, z: -2, kind: "ledger", color: "#b4536a" },
  { id: "finance", name: "การเงิน", x: 10.2, z: 2.4, kind: "safe", color: "#1f7a90" },
];

const RECEIPT = { kind: "paper", title: "ใบรับสินค้า", code: "รับ", color: "#0f766e", slot: -0.75 } as const;
const BILL = { kind: "paper", origin: "supplier", title: "บิลซื้อ", code: "บิล", color: "#b4536a", slot: 0.35 } as const;
const PAPERS: Record<string, PropDef> = {
  pr: { id: "pr", kind: "paper", title: "ใบเสนอซื้อ", code: "PR", color: "#3b6ea8", slot: -0.75 },
  po: { id: "po", kind: "paper", title: "ใบสั่งซื้อ", code: "PO", color: "#6d5bb5", slot: 0.35 },
  receipt: { ...RECEIPT, id: "receipt" },
  receipt2: { ...RECEIPT, id: "receipt2", title: "ใบรับงวด 2", stack: 1 },
  cancel: { id: "cancel", kind: "paper", title: "ใบยกเลิก PO", code: "เลิก", color: "#a8622a", slot: 0.35, stack: 1 },
  bill: { ...BILL, id: "bill" },
  bill2: { ...BILL, id: "bill2", title: "บิลซื้องวด 2", stack: 1 },
  taxInvoice: { id: "taxInvoice", kind: "paper", origin: "supplier", title: "ใบกำกับภาษี", code: "ภาษี", color: "#1f7a90", slot: -0.75 },
  payment: { id: "payment", kind: "paper", origin: "accounting", title: "ใบจ่ายชำระหนี้", code: "จ่าย", color: "#1f7a90", slot: 0 },
};
const COINS: PropDef = { id: "cash", kind: "coins", origin: "finance", title: "เงิน", code: "", color: "#f59e0b", slot: 0 };

const WHOLE: GoodsDef[] = [{ id: "goods", origin: "supplier", boxes: 10, yard: 0, shelf: 0 }];
const LOTS: GoodsDef[] = [
  { id: "goods", origin: "supplier", boxes: 4, yard: 6, shelf: 0 },
  { id: "goods2", origin: "supplier", boxes: 4, yard: 2, shelf: 4 },
  { id: "cancelled", origin: "supplier", boxes: 2, yard: 0, shelf: 8 },
];

const ACCOUNTS: Flow["accounts"] = {
  goods: { name: "สินค้าคงเหลือ", code: "1131-00", normal: "Dr" },
  vat: { name: "ภาษีซื้อ", code: "1151-00", normal: "Dr" },
  vatPending: { name: "ภาษีซื้อยังไม่ถึงกำหนด", code: "1152-00", normal: "Dr" },
  payable: { name: "เจ้าหนี้การค้า", code: "2111-00", normal: "Cr" },
  payablePending: { name: "เจ้าหนี้ยังไม่ถึงกำหนดตั้งหนี้", normal: "Cr" },
  cash: { name: "เงินสด", normal: "Dr" },
};

function tilesFor(route: PurchaseRoute): Tile[] {
  const splitBill = route === "goodsFirst" || route === "partial";
  const payable: Tile = { label: "เจ้าหนี้การค้า", outsider: true, column: "เจ้าหนี้", hint: "ยอดที่ต้องจ่ายผู้ขาย", unit: "บาท", from: "accounting", source: { plus: ["payable"] } };
  const payablePending: Tile = { label: "เจ้าหนี้รอบิล", outsider: true, column: "หนี้รอบิล", hint: "ได้ของแล้ว แต่ยังไม่ได้รับบิล", unit: "บาท", from: "accounting", source: { plus: ["payablePending"] } };
  const vatPending: Tile = { label: "ภาษีซื้อรอใบกำกับ", column: "ภาษีรอ", hint: "ยังใช้สิทธิไม่ได้จนกว่าจะได้ใบกำกับภาษี", unit: "บาท", from: "accounting", source: { plus: ["vatPending"] } };
  return [
    { label: "ค้างรับ", column: "ค้างรับ", hint: "สั่งแล้วแต่ของยังไม่มา", unit: "หน่วย", from: "purchasing", source: { quantity: "pending" } },
    { label: "สต็อกในคลัง", column: "สต็อก", hint: "ของที่รับเข้าคลังแล้ว", unit: "หน่วย", from: "warehouse", source: { quantity: "stock" } },
    { label: "มูลค่าสินค้า", column: "สินค้า", hint: "สินค้าคงเหลือในบัญชี", unit: "บาท", from: "accounting", source: { plus: ["goods"] } },
    ...(splitBill ? [payablePending] : []),
    ...(splitBill || route === "noInvoice" ? [vatPending] : []),
    { label: "ภาษีซื้อ", column: "ภาษีซื้อ", hint: "ใช้สิทธิหักภาษีขายได้", unit: "บาท", from: "accounting", source: { plus: ["vat"] } },
    ...(route === "cash" ? [] : [payable]),
    { label: "จ่ายแล้ว", column: "จ่ายแล้ว", hint: "เงินที่ออกจากกิจการ", unit: "บาท", from: "finance", source: { minus: ["cash"] } },
  ];
}

function requestSteps(): Step[] {
  return [
    {
      id: "pr", title: "ขอซื้อ", menu: "3001 ใบเสนอซื้อสินค้า (PR)", manual: `${MANUAL}#pr`,
      what: "ผู้ขอซื้อเปิดใบเสนอซื้อ ระบุสินค้าและจำนวน 10 หน่วย",
      why: "ใบนี้เป็นแค่คำขอ ยังไม่ได้สั่งใคร สต็อกและบัญชีจึงยังไม่ขยับ",
      focus: ["requester", "approver"],
      moves: [{ prop: "pr", to: "requester", start: 0.2, duration: 1.3 }],
      doc: { prop: "pr", flag: 2 },
    },
    {
      id: "pr-approve", title: "อนุมัติขอซื้อ", menu: "3002 อนุมัติใบเสนอซื้อสินค้า", manual: `${MANUAL}#pr`,
      what: "ผู้มีสิทธิ์ตรวจจำนวนและราคา กดอนุมัติ แล้วฝ่ายจัดซื้อดึงใบนี้ไปสั่งซื้อต่อ",
      why: "ถ้าบริษัทเลือกให้อ้างอิงเฉพาะใบที่อนุมัติแล้ว ใบที่ยังไม่อนุมัติจะดึงไปสั่งซื้อไม่ได้",
      focus: ["requester", "approver", "purchasing"],
      moves: [
        { prop: "pr", to: "approver", start: 0.2, duration: 1.4 },
        { prop: "pr", to: "purchasing", start: 2.7, duration: 1.4 },
      ],
      stamps: [{ prop: "pr", at: 2.05 }],
    },
  ];
}

function orderSteps(edition: Edition): Step[] {
  const amount = amountOf(ORDERED);
  const order: Step = {
    id: "po", title: "สั่งซื้อ", menu: "3003 ใบสั่งซื้อสินค้า (PO)", manual: `${MANUAL}#po`,
    what: edition === "pro"
      ? "ฝ่ายจัดซื้อดึงใบเสนอซื้อมาเปิดเป็นใบสั่งซื้อ 10 หน่วย เลือกผู้ขายและตรวจราคา"
      : "ฝ่ายจัดซื้อเปิดใบสั่งซื้อ 10 หน่วย เลือกผู้ขาย ตรวจราคา แล้วส่งให้ผู้ขาย",
    why: "ระบบเริ่มจำว่าค้างรับ 10 หน่วย แต่ของยังไม่มา สต็อกและบัญชีจึงยังเท่าเดิม",
    focus: ["purchasing", "supplier"],
    moves: [{ prop: "po", to: "purchasing", start: 0.2, duration: 1.3 }],
    quantity: { pending: ORDERED },
    doc: { prop: "po", flag: 6 },
    calc: [
      calc("ราคาต่อหน่วย", `${formatBaht(amount.base)} ÷ ${ORDERED}`, "บาทต่อหน่วย"),
      calc("มูลค่าที่สั่ง", `${ORDERED} × ${formatBaht(PRICE)}`, "บาท"),
      running("ค้างรับ", 0n, ORDERED, "หน่วย"),
    ],
  };
  if (edition === "standard") {
    order.moves.push({ prop: "po", to: "supplier", start: 1.8, duration: 1.6 });
    return [order];
  }
  return [order, {
    id: "po-approve", title: "อนุมัติสั่งซื้อ", menu: "3004 อนุมัติใบสั่งซื้อสินค้า", manual: `${MANUAL}#po`,
    what: "ผู้มีสิทธิ์ตรวจผู้ขาย รายการ และยอดรวม กดอนุมัติ แล้วส่งใบสั่งซื้อให้ผู้ขาย",
    why: "ถ้าบริษัทเลือกให้อ้างอิงเฉพาะใบที่อนุมัติแล้ว ต้องผ่านขั้นนี้ก่อนจึงจะรับสินค้าได้",
    focus: ["approver", "purchasing", "supplier"],
    moves: [
      { prop: "po", to: "approver", start: 0.2, duration: 1.4 },
      { prop: "po", to: "supplier", start: 2.7, duration: 1.6 },
    ],
    stamps: [{ prop: "po", at: 2.05 }],
  }];
}

/** ยอดก่อนเริ่มขั้น ใช้แสดงการบวกต่อจากของเดิม */
interface Before { pending: bigint; stock: bigint; goods: bigint }
const FRESH: Before = { pending: ORDERED, stock: 0n, goods: zero };

/** วิธีคำนวณตอนรับของ vat และ total คือช่องยอดที่ภาษีกับหนี้ไปลง */
function receiveCalc(quantity: bigint, before: Before, tiles: { vat: string; total: string }): Calc[] {
  const amount = amountOf(quantity);
  const first = before.stock === 0n;
  return [
    running("ค้างรับ", before.pending, -quantity, "หน่วย"),
    running("สต็อกในคลัง", before.stock, quantity, "หน่วย"),
    calc("มูลค่าที่รับ", `${quantity} × ${formatBaht(PRICE)}`, "บาท", first ? "มูลค่าสินค้า" : undefined),
    ...(first ? [] : [running("มูลค่าสินค้า", before.goods, amount.base, "บาท")]),
    ...vatLines(amount, "ภาษีซื้อ 7%", "รวมที่ต้องจ่าย", tiles),
    calc("ทุนต่อหน่วย (ไม่รวมภาษี)", `${formatBaht(before.goods + amount.base)} ÷ ${before.stock + quantity}`, "บาทต่อหน่วย"),
  ];
}

/** รับของกับบันทึกบิลในใบเดียว: ซื้อเชื่อ ซื้อสด หรือรอใบกำกับภาษี */
function receiveTogether(route: "together" | "noInvoice" | "cash"): Step {
  const { base, vat, total } = amountOf(ORDERED);
  const step: Step = {
    id: "receive", title: "รับของพร้อมบิล", menu: "3011 ซื้อสินค้า/ตั้งหนี้ซื้อ", manual: `${MANUAL}#direct`,
    what: "ของ 10 หน่วยมาถึงพร้อมบิล ดึงใบสั่งซื้อมาบันทึกครั้งเดียว ได้ทั้งรับของและตั้งหนี้",
    why: `ค้างรับหมดไป สต็อกเพิ่ม 10 หน่วย และเริ่มเป็นหนี้ผู้ขาย ${formatBaht(total)} บาท รวมภาษีมูลค่าเพิ่ม`,
    focus: ["supplier", "warehouse", "accounting"],
    moves: [
      { prop: "goods", to: "warehouse", start: 0.2, duration: 11.3 },
      { prop: "bill", to: "accounting", start: 10.3, duration: 2 },
    ],
    quantity: { pending: -ORDERED, stock: ORDERED },
    doc: { prop: "bill", flag: 12 },
    calc: receiveCalc(ORDERED, FRESH, {
      vat: route === "noInvoice" ? "ภาษีซื้อรอใบกำกับ" : "ภาษีซื้อ",
      total: route === "cash" ? "จ่ายแล้ว" : "เจ้าหนี้การค้า",
    }),
    gl: [
      { account: "goods", side: "Dr", amount: base },
      { account: route === "noInvoice" ? "vatPending" : "vat", side: "Dr", amount: vat },
      { account: route === "cash" ? "cash" : "payable", side: "Cr", amount: total },
    ],
  };
  if (route === "noInvoice") {
    return {
      ...step, title: "รับของ รอใบกำกับ", manual: `${MANUAL}#missing-tax-inv`,
      what: "28 ม.ค. ของ 10 หน่วยมาถึง แต่ผู้ขายยังไม่ให้ใบกำกับภาษี บันทึกบิลซื้อโดยเว้นเลขที่ใบกำกับไว้",
      why: `เริ่มเป็นหนี้ ${formatBaht(total)} บาทแล้ว แต่ภาษี ${formatBaht(vat)} บาทต้องพักรอ ยังไม่เข้ารายงานภาษีซื้อเดือน ม.ค.`,
    };
  }
  if (route === "cash") {
    return {
      ...step, title: "ซื้อสด", manual: `${MANUAL}#buy-cash`,
      what: "ของมาพร้อมบิล เลือกซื้อสินค้าเงินสด แล้วกรอกวิธีจ่ายและยอดในแท็บการรับ/จ่ายชำระเงินให้ตรงกับบิล",
      why: `จ่ายครบ ${formatBaht(total)} บาทในบิลเดียว จึงไม่มีเจ้าหนี้ค้าง และไม่ต้องจ่ายชำระหนี้อีก`,
      focus: [...step.focus, "finance"],
      moves: [...step.moves, { prop: "cash", to: "supplier", start: 12.4, duration: 2.6 }],
    };
  }
  return step;
}

function taxInvoiceStep(): Step {
  const { vat } = amountOf(ORDERED);
  return {
    id: "tax-invoice", title: "ได้ใบกำกับ", manual: `${MANUAL}#missing-tax-inv`,
    what: "5 ก.พ. ผู้ขายส่งใบกำกับภาษี TAX-SUP-001 มาให้ กรอกเลขที่และวันที่ตามใบจริง",
    why: `ภาษีที่พักไว้ย้ายมาเป็นภาษีซื้อ ${formatBaht(vat)} บาท เข้ารายงานเดือน ก.พ. ซึ่งเป็นเดือนที่ใช้สิทธิจริง ส่วนหนี้และสต็อกเท่าเดิม`,
    focus: ["supplier", "accounting"],
    moves: [{ prop: "taxInvoice", to: "accounting", start: 0.2, duration: 2 }],
    calc: [running("ภาษีซื้อรอใบกำกับ", vat, -vat, "บาท"), running("ภาษีซื้อ", zero, vat, "บาท")],
    gl: [
      { account: "vat", side: "Dr", amount: vat },
      { account: "vatPending", side: "Cr", amount: vat },
    ],
  };
}

interface Round { id: string; title: string; quantity: bigint; goods: string; receipt: string; before: Before; duration: number }

function receiveFirst({ id, title, quantity, goods, receipt, before, duration }: Round): Step {
  const { base, vat, total } = amountOf(quantity);
  const left = before.pending - quantity;
  return {
    id, title, menu: "3014 รับสินค้าตามใบสั่งซื้อ (ทยอยรับ)", manual: `${MANUAL}#partial`,
    what: `ของ ${quantity} หน่วยมาถึงก่อนบิล คลังดึงยอดค้างจากใบสั่งซื้อมาบันทึกใบรับสินค้าตามจำนวนที่รับจริง`,
    why: left > 0n
      ? `สต็อกเพิ่ม ${quantity} หน่วย ยังค้างรับอีก ${left} หน่วย และยังไม่มีบิล ยอดหนี้กับภาษีซื้อจึงพักรอไว้ก่อน`
      : "รับครบแล้ว สต็อกเพิ่ม แต่ยังไม่มีบิล ยอดหนี้และภาษีซื้อจึงพักรอไว้ก่อน",
    focus: ["supplier", "warehouse", "accounting"],
    moves: [
      { prop: goods, to: "warehouse", start: 0.2, duration },
      { prop: receipt, to: "warehouse", start: duration - 0.8, duration: 1.2 },
      { prop: receipt, to: "accounting", start: duration + 0.6, duration: 1.4 },
    ],
    quantity: { pending: -quantity, stock: quantity },
    doc: { prop: receipt, flag: 310 },
    calc: receiveCalc(quantity, before, { vat: "ภาษีซื้อรอใบกำกับ", total: "เจ้าหนี้รอบิล" }),
    gl: [
      { account: "goods", side: "Dr", amount: base },
      { account: "vatPending", side: "Dr", amount: vat },
      { account: "payablePending", side: "Cr", amount: total },
    ],
  };
}

function billStep(id: string, title: string, bill: string, quantity: bigint, earlier: bigint, stock: bigint): Step {
  const { vat, total } = amountOf(quantity);
  const before = amountOf(earlier);
  return {
    id, title, menu: "3016 ตั้งหนี้ซื้อจากการรับสินค้า", manual: `${MANUAL}#partial`,
    what: "บิลมาถึง ฝ่ายบัญชีดึงใบรับสินค้ามาเทียบจำนวน ราคา และยอดตามบิล แล้วตั้งหนี้",
    why: "ยอดที่พักไว้ย้ายมาเป็นเจ้าหนี้การค้าและภาษีซื้อ ส่วนสต็อกและค้างรับเท่าเดิม เพราะนับไปแล้วตอนรับของ",
    focus: ["supplier", "warehouse", "accounting"],
    moves: [{ prop: bill, to: "accounting", start: 0.2, duration: 2 }],
    doc: { prop: bill, flag: 315 },
    calc: [
      running("เจ้าหนี้รอบิล", total, -total, "บาท"),
      running("เจ้าหนี้การค้า", before.total, total, "บาท"),
      running("ภาษีซื้อรอใบกำกับ", vat, -vat, "บาท"),
      running("ภาษีซื้อ", before.vat, vat, "บาท"),
      calc("สต็อก (ไม่เพิ่มซ้ำ)", `${stock} + 0`, "หน่วย"),
    ],
    gl: [
      { account: "payablePending", side: "Dr", amount: total },
      { account: "vat", side: "Dr", amount: vat },
      { account: "payable", side: "Cr", amount: total },
      { account: "vatPending", side: "Cr", amount: vat },
    ],
  };
}

function partialSteps(): Step[] {
  const [first, second] = [4n, 4n];
  const left = ORDERED - first - CANCELLED;
  return [
    receiveFirst({ id: "receive", title: "รับงวด 1", quantity: first, goods: "goods", receipt: "receipt", before: FRESH, duration: 9.5 }),
    {
      id: "cancel", title: "ยกเลิกบางส่วน", menu: "3021 ยกเลิกใบสั่งซื้อสินค้า", manual: `${MANUAL}#return-or-cancel`,
      what: `ไม่ต้องการของแล้ว ${CANCELLED} หน่วย ฝ่ายจัดซื้อยกเลิกใบสั่งซื้อเฉพาะส่วนที่ยังไม่มา แล้วแจ้งผู้ขาย`,
      why: `ค้างรับลดเหลือ ${left} หน่วย ของที่รับแล้วกับยอดบัญชีไม่เปลี่ยน เพราะยกเลิกเฉพาะส่วนที่ยังไม่มา`,
      focus: ["purchasing", "supplier"],
      moves: [
        { prop: "cancel", to: "purchasing", start: 0.2, duration: 1.3 },
        { prop: "cancel", to: "supplier", start: 1.8, duration: 1.6 },
      ],
      quantity: { pending: -CANCELLED },
      doc: { prop: "cancel", flag: 7 },
      calc: [calc("สั่ง − รับ − ยกเลิก", `${ORDERED} − ${first} − ${CANCELLED}`, "หน่วย", "ค้างรับ")],
    },
    billStep("bill", "บิลงวด 1", "bill", first, 0n, first),
    receiveFirst({
      id: "receive2", title: "รับงวด 2", quantity: second, goods: "goods2", receipt: "receipt2", duration: 12.9,
      before: { pending: left, stock: first, goods: amountOf(first).base },
    }),
    billStep("bill2", "บิลงวด 2", "bill2", second, first, first + second),
  ];
}

function payStep(received: bigint): Step {
  const { total } = amountOf(received);
  return {
    id: "pay", title: "จ่ายเงิน", menu: "5016 จ่ายชำระหนี้ (เจ้าหนี้)", manual: `${MANUAL}#pay`,
    what: "ถึงกำหนดจ่าย ดึงเอกสารค้างชำระ ตรวจยอดของแต่ละบิลและวิธีจ่าย แล้วจ่ายให้ผู้ขายครบ",
    why: `หนี้ผู้ขายกลับเป็น 0.00 และเงินออกจากกิจการ ${formatBaht(total)} บาท ส่วนสต็อกไม่เปลี่ยน`,
    focus: ["supplier", "accounting", "finance"],
    moves: [
      { prop: "payment", to: "finance", start: 0.2, duration: 1.8 },
      { prop: "cash", to: "supplier", start: 2.2, duration: 2.6 },
    ],
    doc: { prop: "payment", flag: 19 },
    calc: [running("เจ้าหนี้การค้า", total, -total, "บาท"), running("จ่ายแล้ว", zero, total, "บาท")],
    gl: [
      { account: "payable", side: "Dr", amount: total },
      { account: "cash", side: "Cr", amount: total },
    ],
  };
}

function checkStep(route: PurchaseRoute, received: bigint, papers: PropDef[]): Step {
  const { total, vat } = amountOf(received);
  const partial = route === "partial";
  const oneBill = route !== "goodsFirst" && !partial;
  return {
    id: "check", title: "ตรวจสอบ", menu: "Document Flow และรายงานเมนูซื้อ", manual: `${MANUAL}#check`,
    what: "เปิด Document Flow ดูว่าเอกสารทุกใบต่อกันครบ แล้วเทียบกับรายงาน",
    why: route === "cash"
      ? "ของครบ จ่ายครบ เอกสารต่อกันทุกใบ งานซื้อรอบนี้จึงปิดได้จริง"
      : "ของครบ หนี้หมด เอกสารต่อกันทุกใบ งานซื้อรอบนี้จึงปิดได้จริง",
    focus: [],
    moves: showOnScreen(papers),
    calc: [
      calc(partial ? "สั่ง − ยกเลิก − รับ" : "สั่ง − รับ", partial ? `${ORDERED} − ${CANCELLED} − ${received}` : `${ORDERED} − ${received}`, "หน่วย"),
      calc("ยอดบิล − จ่ายแล้ว", `${formatBaht(total)} − ${formatBaht(total)}`, "บาท"),
      calc("สต็อก × ทุนต่อหน่วย", `${received} × ${formatBaht(PRICE)}`, "บาท"),
    ],
    checks: [
      `3039 รายงานสถานะใบสั่งซื้อ: ${partial ? "ไม่เหลือยอดให้รับเพิ่ม" : "รับครบแล้ว"}`,
      "3040 รายงานค้างรับสินค้า: เหลือ 0 หน่วย",
      oneBill
        ? "3049 รายงานการซื้อสินค้า/ตั้งหนี้: มีบิลซื้อใบนี้"
        : `3052 รายงานรับสินค้า ตรงกับ 3054 รายงานตั้งหนี้จากการรับสินค้า${partial ? " ทั้งสองงวด" : ""}`,
      ...(route === "noInvoice" ? [`รายงานภาษีซื้อเดือน ก.พ. มี TAX-SUP-001 ภาษี ${formatBaht(vat)} บาท ส่วนเดือน ม.ค. ไม่มี`] : []),
    ],
  };
}

function routeSteps(route: PurchaseRoute): Step[] {
  switch (route) {
    case "partial": return partialSteps();
    case "goodsFirst": return [
      receiveFirst({ id: "receive", title: "รับของ", quantity: ORDERED, goods: "goods", receipt: "receipt", before: FRESH, duration: 11.3 }),
      billStep("bill", "บิลมา ตั้งหนี้", "bill", ORDERED, 0n, ORDERED),
    ];
    case "noInvoice": return [receiveTogether(route), taxInvoiceStep()];
    default: return [receiveTogether(route)];
  }
}

const EXAMPLE: Record<PurchaseRoute, string> = {
  together: "ซื้อเชื่อ 10 หน่วย",
  goodsFirst: "ซื้อเชื่อ 10 หน่วย ของมาก่อนบิล",
  partial: "สั่ง 10 หน่วย รับ 4 ยกเลิก 2 แล้วรับอีก 4 หน่วย",
  noInvoice: "ซื้อเชื่อ 10 หน่วย ได้ใบกำกับภาษีเดือนถัดไป",
  cash: "ซื้อเงินสด 10 หน่วย",
};

export function buildPurchaseFlow(route: PurchaseRoute, edition: Edition): Flow {
  const received = route === "partial" ? ORDERED - CANCELLED : ORDERED;
  const steps = [
    ...(edition === "pro" ? requestSteps() : []),
    ...orderSteps(edition),
    ...routeSteps(route),
    ...(route === "cash" ? [] : [payStep(received)]),
  ];
  const papers = papersUsed(steps, PAPERS);
  steps.push(checkStep(route, received, papers));
  const goods = route === "partial" ? LOTS : WHOLE;
  return {
    id: `purchase-${route}-${edition}`,
    title: "งานสั่งซื้อ",
    guide: { href: MANUAL, text: "ขั้นตอนการจัดซื้อ" },
    example: `ตัวเลขตัวอย่างจากคู่มือ: ${EXAMPLE[route]} · ราคาหน่วยละ ${formatBaht(PRICE)} บาท คิดจากยอดซื้อ 10,000.00 บาทหาร 10 หน่วย`
      + " ภาษีมูลค่าเพิ่ม 7% · ลงบัญชีสต็อกแบบต่อเนื่อง (Perpetual)",
    stations: stationsUsed(STATIONS, steps, goods),
    props: [...papers, COINS],
    goods,
    accounts: ACCOUNTS,
    tiles: tilesFor(route),
    steps,
  };
}
