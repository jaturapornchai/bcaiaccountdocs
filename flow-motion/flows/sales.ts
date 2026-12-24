import { calc, running } from "../lib/calc.ts";
import { baht, formatBaht } from "../lib/money.ts";
import { papersUsed, showOnScreen, stationsUsed, vatLines, zero } from "./shared.ts";
import type { Amount } from "./shared.ts";
import type { Calc, Flow, GlLine, GoodsDef, PropDef, Station, Step, Tile } from "./types.ts";

export type SaleCase = "billed" | "direct" | "cash" | "return" | "debit";
export type SalesStart = "quotation" | "invoice";

interface Deal extends Amount { quantity: bigint; cost: bigint; discount: boolean; source: string }

// ตัวเลขขายจาก flow/so.html ส่วนสต็อก 7 ชิ้นและทุนชิ้นละ 80.00 จาก flow/inventory.html (สินค้า I001 ตัวเดียวกัน)
const PRICE = baht("150.00");
const AGREED_PRICE = baht("170.00");
const UNIT_COST = baht("80.00");
const OPENING_STOCK = 7n;
const CREDIT: Deal = {
  quantity: 2n, base: baht("300.00"), vat: baht("21.00"), total: baht("321.00"), cost: UNIT_COST * 2n, discount: false, source: "SAL-H06 และ SAL-H07",
};
const CASH: Deal = {
  quantity: 1n, base: PRICE, vat: baht("10.50"), total: baht("160.50"), cost: UNIT_COST, discount: false, source: "SAL-H08",
};
/** บิลขายเชื่อลด 5% ที่คู่มือใช้ฝึกรับคืนและเพิ่มหนี้ */
const PRACTICE: Deal = {
  quantity: 2n, base: baht("285.00"), vat: baht("19.95"), total: baht("304.95"), cost: UNIT_COST * 2n, discount: true, source: "SAL-H09",
};
const RETURNED: Amount = { base: baht("142.50"), vat: baht("9.98"), total: baht("152.48") };
const ADDED: Amount = { base: baht("19.00"), vat: baht("1.33"), total: baht("20.33") };
const MANUAL = "../flow/so.html";
/** คู่มือให้ตัวอย่างเริ่มจากบิลเดิม ไม่ได้ผูกกับใบสั่งขาย */
export const startsFromInvoice = (kind: SaleCase) => kind === "return" || kind === "debit";

const STATIONS: Station[] = [
  { id: "approver", name: "ผู้อนุมัติ", x: -6.6, z: -2, kind: "desk", color: "#2a7f5f" },
  { id: "sales", name: "พนักงานขาย", x: -3.8, z: 2.4, kind: "desk", color: "#6d5bb5" },
  { id: "customer", name: "ลูกค้า", x: 0.6, z: -9.4, kind: "shop", color: "#8a6a3f" },
  { id: "warehouse", name: "คลังสินค้า", x: 4, z: 2.2, kind: "warehouse", color: "#0f766e" },
  { id: "accounting", name: "ฝ่ายบัญชี", x: 7.4, z: -2, kind: "ledger", color: "#b4536a" },
  { id: "finance", name: "การเงิน", x: 10.2, z: 2.4, kind: "safe", color: "#1f7a90" },
];

const PAPERS: Record<string, PropDef> = {
  quotation: { id: "quotation", kind: "paper", title: "ใบเสนอราคา", code: "เสนอ", color: "#3b6ea8", slot: 0.35 },
  order: { id: "order", kind: "paper", origin: "customer", title: "ใบสั่งขาย", code: "สั่ง", color: "#6d5bb5", slot: -0.75 },
  invoice: { id: "invoice", kind: "paper", title: "บิลขาย", code: "บิล", color: "#b4536a", slot: 0.35 },
  billing: { id: "billing", kind: "paper", title: "ใบวางบิล", code: "วาง", color: "#8a6a3f", slot: -0.75 },
  receipt: { id: "receipt", kind: "paper", title: "ใบเสร็จรับเงิน", code: "รับ", color: "#1f7a90", slot: -0.75 },
  creditNote: { id: "creditNote", kind: "paper", origin: "accounting", title: "ใบลดหนี้", code: "ลด", color: "#a8622a", slot: -0.75 },
  debitNote: { id: "debitNote", kind: "paper", origin: "accounting", title: "ใบเพิ่มหนี้", code: "เพิ่ม", color: "#6d5bb5", slot: -0.75, stack: 1 },
};
const COINS: PropDef = { id: "cash", kind: "coins", origin: "customer", title: "เงิน", code: "", color: "#f59e0b", slot: 0 };

/** ของที่ขายวางบนชั้นหลังสุด จึงหยิบออกได้ก่อน ส่วนที่เหลืออยู่กับที่ */
function goodsFor(kind: SaleCase, sold: number): GoodsDef[] {
  const stay = Number(OPENING_STOCK) - sold;
  return [
    { id: "stay", origin: "warehouse", boxes: stay, yard: 0, shelf: 0 },
    { id: "goods", origin: "warehouse", boxes: startsFromInvoice(kind) ? 1 : sold, yard: 0, shelf: stay },
    ...(startsFromInvoice(kind) ? [{ id: "returned", origin: "warehouse" as const, boxes: 1, yard: 1, shelf: stay + 1 }] : []),
  ];
}

const ACCOUNTS: Flow["accounts"] = {
  cash: { name: "เงินสด", normal: "Dr" },
  receivable: { name: "ลูกหนี้การค้า", normal: "Dr" },
  goods: { name: "สินค้าคงเหลือ", code: "1131-00", normal: "Dr" },
  vat: { name: "ภาษีขาย", code: "2121-00", normal: "Cr" },
  income: { name: "รายได้จากการขายสินค้า", normal: "Cr" },
  cost: { name: "ต้นทุนขาย", normal: "Dr" },
  salesReturn: { name: "รับคืนสินค้าจากการขาย", normal: "Dr" },
  extraIncome: { name: "รายได้เพิ่มหนี้ขาย", normal: "Cr" },
};

const incomeLabel = (kind: SaleCase) => (startsFromInvoice(kind) ? "ยอดขายสุทธิ" : "ยอดขาย");

function tilesFor(kind: SaleCase, start: SalesStart): Tile[] {
  const pending: Tile = {
    label: "ค้างส่ง", column: "ค้างส่ง", hint: "ลูกค้าสั่งแล้ว แต่ยังไม่ได้ส่งของ",
    unit: "ชิ้น", from: "sales", source: { quantity: "pending" },
  };
  const receivable: Tile = { label: "ลูกหนี้การค้า", outsider: true, column: "ลูกหนี้", hint: "ยอดที่ลูกค้ายังต้องจ่ายเรา", unit: "บาท", from: "accounting", source: { plus: ["receivable"] } };
  const received: Tile = { label: "รับเงินแล้ว", column: "รับเงิน", hint: "เงินที่เข้ากิจการ", unit: "บาท", from: "finance", source: { plus: ["cash"] } };
  const [plus, minus] = startsFromInvoice(kind) ? [["income", "extraIncome"], ["salesReturn"]] : [["income"], []];
  return [
    ...(start === "quotation" ? [pending] : []),
    { label: "สต็อกในคลัง", column: "สต็อก", hint: "ของที่ยังอยู่ในคลัง", unit: "ชิ้น", from: "warehouse", source: { quantity: "stock" } },
    ...(kind === "cash" ? [] : [receivable]),
    ...(startsFromInvoice(kind) ? [] : [received]),
    {
      label: incomeLabel(kind), column: "ยอดขาย", unit: "บาท", from: "accounting", source: { plus, minus },
      hint: startsFromInvoice(kind) ? "หักของที่คืนและบวกส่วนเพิ่มหนี้ ไม่รวมภาษี" : "รายได้ ไม่รวมภาษีมูลค่าเพิ่ม",
    },
    { label: "ภาษีขาย", column: "ภาษีขาย", hint: "เก็บจากลูกค้าไว้นำส่งสรรพากร", unit: "บาท", from: "accounting", source: { plus: ["vat"] } },
    { label: "ต้นทุนขาย", column: "ต้นทุน", hint: "ทุนของสินค้าที่ขายออกไป", unit: "บาท", from: "accounting", source: { plus: ["cost"] } },
    { label: "กำไรขั้นต้น", column: "กำไร", hint: "ยอดขายหักต้นทุนขาย", unit: "บาท", from: "accounting", source: { plus, minus: [...minus, "cost"] } },
  ];
}

function quotationSteps(deal: Deal): Step[] {
  const { quantity } = deal;
  return [
    {
      id: "quote", title: "เสนอราคา", menu: "4001 ใบเสนอราคาขาย", manual: `${MANUAL}#menu-4001`,
      what: `พนักงานขายเปิดใบเสนอราคา เลือกลูกค้า แล้วกรอกสินค้า ${quantity} ชิ้น ราคาชิ้นละ ${formatBaht(PRICE)} บาท`,
      why: "ใบนี้เป็นแค่การเสนอราคา ลูกค้ายังไม่ตกลงซื้อ สต็อก หนี้ และบัญชีจึงยังไม่ขยับ",
      focus: ["approver", "sales"],
      moves: [{ prop: "quotation", to: "sales", start: 0.2, duration: 1.3 }],
      doc: { prop: "quotation", flag: 30 },
      calc: [calc("มูลค่าที่เสนอ", `${quantity} × ${formatBaht(PRICE)}`, "บาท"), ...vatLines(deal, "ภาษี 7%", "รวมที่ลูกค้าต้องจ่าย")],
    },
    {
      id: "quote-approve", title: "อนุมัติราคา", menu: "4002 อนุมัติใบเสนอราคาขาย", manual: `${MANUAL}#menu-4002`,
      what: "ผู้มีสิทธิ์ตรวจราคาและเงื่อนไข กดบันทึกอนุมัติ แล้วส่งใบเสนอราคาให้ลูกค้า",
      why: "ราคาผ่านการตรวจก่อนถึงมือลูกค้า ยอดทุกช่องยังเท่าเดิม เพราะยังไม่มีการซื้อขาย",
      focus: ["approver", "sales", "customer"],
      moves: [
        { prop: "quotation", to: "approver", start: 0.2, duration: 1.4 },
        { prop: "quotation", to: "customer", start: 2.7, duration: 1.6 },
      ],
      stamps: [{ prop: "quotation", at: 2.05 }],
    },
    {
      id: "order", title: "สั่งขาย", menu: "4005 ใบสั่งขายสินค้า", manual: `${MANUAL}#menu-4005`,
      what: `ลูกค้าตกลงซื้อ พนักงานขายดึงใบเสนอราคามาเปิดเป็นใบสั่งขาย ${quantity} ชิ้น`,
      why: `ระบบเริ่มจำว่าค้างส่ง ${quantity} ชิ้น แต่ของยังอยู่ในคลัง จึงยังไม่ตัดสต็อกและลูกค้ายังไม่เป็นหนี้`,
      focus: ["sales", "customer"],
      moves: [{ prop: "order", to: "sales", start: 0.2, duration: 2 }],
      quantity: { pending: quantity },
      doc: { prop: "order", flag: 36 },
      calc: [running("ค้างส่ง", 0n, quantity, "ชิ้น"), calc("พอส่งไหม: สต็อก − ค้างส่ง", `${OPENING_STOCK} − ${quantity}`, "ชิ้น")],
    },
    {
      id: "order-approve", title: "อนุมัติสั่งขาย", menu: "4006 อนุมัติใบสั่งขายสินค้า", manual: `${MANUAL}#menu-4006`,
      what: "ผู้อนุมัติตรวจวงเงินและจำนวนสินค้า กดบันทึกอนุมัติ ใบสั่งขายจึงพร้อมดึงไปเปิดบิล",
      why: "ถ้าบริษัทเลือกให้อ้างอิงเฉพาะใบสั่งขายที่อนุมัติแล้ว ต้องผ่านขั้นนี้ก่อนจึงจะเปิดบิลขายได้",
      focus: ["approver", "sales"],
      moves: [
        { prop: "order", to: "approver", start: 0.2, duration: 1.4 },
        { prop: "order", to: "sales", start: 2.7, duration: 1.4 },
      ],
      stamps: [{ prop: "order", at: 2.05 }],
    },
  ];
}

/** ยอดขาย ภาษี สต็อก ต้นทุน และกำไรของบิลนี้ ทีละบรรทัด */
function saleCalc({ quantity, base, vat, total, cost, discount }: Deal, kind: SaleCase, start: SalesStart): Calc[] {
  const listed = `${quantity} × ${formatBaht(PRICE)}`;
  const off = calc("ส่วนลด 5%", `${listed} × 5%`, "บาท");
  const left = OPENING_STOCK - quantity;
  return [
    ...(discount ? [off] : []),
    calc("มูลค่าขาย", discount ? `${listed} − ${formatBaht(off.result)}` : listed, "บาท", incomeLabel(kind)),
    ...vatLines({ base, vat, total }, "ภาษีขาย 7%", "รวมที่ลูกค้าต้องจ่าย", { vat: "ภาษีขาย", total: kind === "cash" ? "รับเงินแล้ว" : "ลูกหนี้การค้า" }),
    ...(start === "quotation" ? [running("ค้างส่ง", quantity, -quantity, "ชิ้น")] : []),
    running("สต็อกในคลัง", OPENING_STOCK, -quantity, "ชิ้น"),
    calc("ทุนของที่ส่งออก", `${quantity} × ${formatBaht(UNIT_COST)}`, "บาท", "ต้นทุนขาย"),
    calc("มูลค่าของที่เหลือ", `${left} × ${formatBaht(UNIT_COST)}`, "บาท"),
    calc("กำไรขั้นต้น", `${formatBaht(base)} − ${formatBaht(cost)}`, "บาท", "กำไรขั้นต้น"),
  ];
}

function saleStep(deal: Deal, kind: SaleCase, start: SalesStart): Step {
  const { quantity, base, vat, total, cost } = deal;
  const cash = kind === "cash";
  const opening = start === "quotation" ? "ดึงใบสั่งขายมาเปิดบิล" : "เปิดบิลขายและกรอกรายการเอง";
  const goods = startsFromInvoice(kind) ? ["goods", "returned"] : ["goods"];
  const revenue: GlLine[] = [
    { account: cash ? "cash" : "receivable", side: "Dr", amount: total },
    { account: "income", side: "Cr", amount: base },
    { account: "vat", side: "Cr", amount: vat },
  ];
  return {
    id: "sale", title: cash ? "ขายสด" : "ขายเชื่อ", menu: "4013 ขายสินค้า/บริการ", manual: `${MANUAL}#menu-4013`,
    what: cash
      ? `${opening}แบบขายสด ส่งของ ${quantity} ชิ้น และกรอกยอดรับเงินในบิลเลย`
      : `${opening}แบบขายเชื่อ${deal.discount ? " ลดราคา 5%" : ""} แล้วส่งของ ${quantity} ชิ้นให้ลูกค้าพร้อมบิล`,
    why: cash
      ? `รับเงินครบในบิล ${formatBaht(total)} บาท จึงไม่มีหนี้ค้าง ไม่ต้องวางบิลหรือรับชำระอีก`
      : `ลูกค้าเริ่มเป็นหนี้ ${formatBaht(total)} บาทรวมภาษี ส่วนทุนของที่ส่งออกไป ${formatBaht(cost)} บาทกลายเป็นต้นทุนขาย`,
    focus: ["sales", "customer", "warehouse", "accounting", ...(cash ? ["finance" as const] : [])],
    moves: [
      { prop: "invoice", to: "sales", start: 0.2, duration: 1.3 },
      { prop: "invoice", to: "accounting", start: 1.7, duration: 1.7 },
      ...goods.map((prop) => ({ prop, to: "customer" as const, start: 3.2, duration: 7 })),
      ...(cash ? [{ prop: "cash", to: "finance" as const, start: 10.3, duration: 2.6 }] : []),
    ],
    quantity: { stock: -quantity, ...(start === "quotation" ? { pending: -quantity } : {}) },
    doc: { prop: "invoice", flag: 44 },
    calc: saleCalc(deal, kind, start),
    gl: [
      ...revenue,
      { account: "cost", side: "Dr", amount: cost },
      { account: "goods", side: "Cr", amount: cost },
    ],
  };
}

function returnStep({ quantity, base, vat, total, cost }: Deal): Step {
  const stock = OPENING_STOCK - quantity;
  const off = calc("ส่วนลดของชิ้นที่คืน", `${formatBaht(PRICE)} × 5%`, "บาท");
  const net = base - RETURNED.base;
  return {
    id: "return", title: "รับคืน ลดหนี้", menu: "4014 รับคืนสินค้า/ลดหนี้ขาย", manual: `${MANUAL}#sale-return`,
    what: "ลูกค้าคืนของ 1 ชิ้น ดึงบิลขายเดิมมาเปิดใบลดหนี้ ตรวจจำนวนที่รับคืนจริงและราคาหลังหักส่วนลด",
    why: `นำยอดลดหนี้ไปหักบิลเดิมทั้งหมด ลูกหนี้จึงเหลือ ${formatBaht(total - RETURNED.total)} บาท ของกลับเข้าคลัง และไม่มีการจ่ายเงินคืน`,
    focus: ["customer", "warehouse", "accounting"],
    moves: [
      { prop: "returned", to: "warehouse", start: 0.2, duration: 6.7 },
      { prop: "creditNote", to: "accounting", start: 6.5, duration: 1.3 },
      { prop: "creditNote", to: "customer", start: 8, duration: 1.7 },
    ],
    quantity: { stock: 1n },
    doc: { prop: "creditNote", flag: 48 },
    calc: [
      off,
      calc("มูลค่าที่คืน", `${formatBaht(PRICE)} − ${formatBaht(off.result)}`, "บาท"),
      ...vatLines(RETURNED, "ภาษีที่คืน 7%", "ยอดลดหนี้"),
      running("ลูกหนี้การค้า", total, -RETURNED.total, "บาท"),
      running("ยอดขายสุทธิ", base, -RETURNED.base, "บาท"),
      running("ภาษีขาย", vat, -RETURNED.vat, "บาท"),
      running("สต็อกในคลัง", stock, 1n, "ชิ้น"),
      running("ต้นทุนขาย", cost, -UNIT_COST, "บาท"),
      calc("กำไรขั้นต้น", `${formatBaht(net)} − ${formatBaht(cost - UNIT_COST)}`, "บาท", "กำไรขั้นต้น"),
    ],
    gl: [
      { account: "salesReturn", side: "Dr", amount: RETURNED.base },
      { account: "vat", side: "Dr", amount: RETURNED.vat },
      { account: "receivable", side: "Cr", amount: RETURNED.total },
      { account: "goods", side: "Dr", amount: UNIT_COST },
      { account: "cost", side: "Cr", amount: UNIT_COST },
    ],
  };
}

function debitStep({ base, vat, total, cost }: Deal): Step {
  const before: Amount = { base: base - RETURNED.base, vat: vat - RETURNED.vat, total: total - RETURNED.total };
  const gap = calc("ราคาที่คิดขาดไป", `${formatBaht(AGREED_PRICE)} − ${formatBaht(PRICE)}`, "บาท");
  return {
    id: "debit", title: "เพิ่มหนี้", menu: "4015 เพิ่มหนี้ขาย/ราคาผิด", manual: `${MANUAL}#sale-debit`,
    what: `ชิ้นที่ลูกค้าเก็บไว้ตกลงกันที่ ${formatBaht(AGREED_PRICE)} บาท แต่บิลคิดแค่ ${formatBaht(PRICE)} บาท เปิดใบเพิ่มหนี้ เลือก 1: ราคาผิด แล้วใส่ส่วนต่าง`,
    why: `หนี้ลูกค้าเพิ่มเป็น ${formatBaht(before.total + ADDED.total)} บาท แต่สต็อกและต้นทุนขายเท่าเดิม เพราะแก้ราคาอย่างเดียว ไม่ได้ส่งของเพิ่ม`,
    focus: ["customer", "accounting"],
    moves: [
      { prop: "debitNote", to: "accounting", start: 0.2, duration: 1.3 },
      { prop: "debitNote", to: "customer", start: 1.8, duration: 1.7 },
    ],
    doc: { prop: "debitNote", flag: 46 },
    calc: [
      gap,
      calc("หลังหักส่วนลด 5%", `${formatBaht(gap.result)} − ${formatBaht(gap.result)} × 5%`, "บาท"),
      ...vatLines(ADDED, "ภาษีที่เพิ่ม 7%", "ยอดเพิ่มหนี้"),
      running("ลูกหนี้การค้า", before.total, ADDED.total, "บาท"),
      running("ยอดขายสุทธิ", before.base, ADDED.base, "บาท"),
      running("ภาษีขาย", before.vat, ADDED.vat, "บาท"),
      calc("กำไรขั้นต้น", `${formatBaht(before.base + ADDED.base)} − ${formatBaht(cost - UNIT_COST)}`, "บาท", "กำไรขั้นต้น"),
    ],
    gl: [
      { account: "receivable", side: "Dr", amount: ADDED.total },
      { account: "extraIncome", side: "Cr", amount: ADDED.base },
      { account: "vat", side: "Cr", amount: ADDED.vat },
    ],
  };
}

function collectSteps({ total }: Deal, kind: SaleCase): Step[] {
  const billing: Step = {
    id: "billing", title: "วางบิล", menu: "6021 ใบวางบิล", manual: `${MANUAL}#menu-6021`,
    what: "ถึงกำหนดวางบิล ดึงบิลขายเชื่อที่ยังค้างมาทำใบวางบิล แล้วส่งให้ลูกค้า",
    why: `ใบวางบิลเป็นการแจ้งเก็บเงิน ลูกค้ายังค้าง ${formatBaht(total)} บาทเท่าเดิม และไม่ลงบัญชี`,
    focus: ["customer", "accounting"],
    moves: [
      { prop: "billing", to: "accounting", start: 0.2, duration: 1.3 },
      { prop: "billing", to: "customer", start: 1.8, duration: 1.7 },
    ],
    doc: { prop: "billing", flag: 235 },
    calc: [calc("ยอดที่วางบิล = ยอดค้าง", `${formatBaht(total)} − 0.00`, "บาท", "ลูกหนี้การค้า")],
  };
  const receive: Step = {
    id: "receive", title: "รับเงิน", menu: "6023 รับชำระหนี้/ใบเสร็จรับเงิน", manual: `${MANUAL}#menu-6023`,
    what: kind === "billed"
      ? "ลูกค้าจ่ายเงิน ดึงใบวางบิลมารับชำระ แล้วตัดกับบิลขายเต็มใบ"
      : "ลูกค้าจ่ายเงิน กดดึงเอกสารค้างชำระ เลือกบิลขายโดยตรง แล้วรับชำระเต็มใบ",
    why: `หนี้ลูกค้ากลับเป็น 0.00 และเงินเข้า ${formatBaht(total)} บาท ยอดขายไม่เพิ่มซ้ำ เพราะนับไปแล้วตอนเปิดบิล`,
    focus: ["customer", "accounting", "finance"],
    moves: [
      { prop: "cash", to: "finance", start: 0.2, duration: 2.6 },
      { prop: "receipt", to: "finance", start: 2.9, duration: 1.3 },
      { prop: "receipt", to: "accounting", start: 4.4, duration: 1.3 },
    ],
    doc: { prop: "receipt", flag: 239 },
    calc: [running("ลูกหนี้การค้า", total, -total, "บาท"), running("รับเงินแล้ว", zero, total, "บาท")],
    gl: [
      { account: "cash", side: "Dr", amount: total },
      { account: "receivable", side: "Cr", amount: total },
    ],
  };
  return kind === "billed" ? [billing, receive] : [receive];
}

/** สูตรตรวจยอดรายบิลจากคู่มือ: ยอดเดิม − รับชำระ − ลดหนี้ + เพิ่มหนี้ */
function billCheck({ base, vat, total }: Deal, kind: SaleCase): Calc[] {
  const debit = kind === "debit";
  const parts = (first: bigint, back: bigint, more: bigint) =>
    `${formatBaht(first)} − ${formatBaht(back)}${debit ? ` + ${formatBaht(more)}` : ""}`;
  const label = debit ? " − ลดหนี้ + เพิ่มหนี้" : " − ลดหนี้";
  return [
    calc(`ยอดค้าง: บิล${label}`, parts(total, RETURNED.total, ADDED.total), "บาท", "ลูกหนี้การค้า"),
    calc(`ฐานขาย${label}`, parts(base, RETURNED.base, ADDED.base), "บาท", "ยอดขายสุทธิ"),
    calc(`ภาษีขาย${label}`, parts(vat, RETURNED.vat, ADDED.vat), "บาท", "ภาษีขาย"),
  ];
}

function checkStep(deal: Deal, kind: SaleCase, start: SalesStart, papers: PropDef[]): Step {
  const total = formatBaht(deal.total);
  const left = OPENING_STOCK - deal.quantity;
  const screen = { id: "check", title: "ตรวจสอบ", menu: "Document Flow และยอดรายบิล", manual: `${MANUAL}#sal-examples`, focus: [], moves: showOnScreen(papers) };
  if (startsFromInvoice(kind)) {
    const debit = kind === "debit";
    return {
      ...screen,
      what: "เปิด Document Flow ดูว่าทุกใบอ้างบิลขายเดิมใบเดียวกัน แล้วตรวจยอดค้าง ฐานขาย และภาษีขาย",
      why: "นับแต่ละรายการครั้งเดียว ฐานขายบวกภาษีที่เหลือต้องเท่ายอดค้างของบิลพอดี",
      calc: billCheck(deal, kind),
      checks: [
        `ใบลดหนี้${debit ? "และใบเพิ่มหนี้" : ""}อ้างเลขบิลขายเดิม`,
        "ใช้ยอดภาษีที่ปัดแยกแต่ละใบ ไม่คิดภาษีใหม่จากฐานรวม",
        "หักหนี้ในบิลแล้ว จึงไม่มีการจ่ายเงินคืนลูกค้าอีก",
      ],
    };
  }
  return {
    ...screen,
    what: "เปิด Document Flow ดูว่าเอกสารทุกใบต่อกันครบ แล้วตรวจของที่ส่ง เงินที่รับ และภาษีขาย",
    why: "ส่งของครบ รับเงินครบ และภาษีขายตรงกับบิล งานขายรอบนี้จึงปิดได้จริง",
    calc: [
      calc("ยอดบิล − รับเงินแล้ว", `${total} − ${total}`, "บาท"),
      calc("มูลค่าของที่เหลือ", `${left} × ${formatBaht(UNIT_COST)}`, "บาท"),
    ],
    checks: [
      ...(start === "quotation" ? ["ค้างส่งเหลือ 0 ชิ้น เพราะบิลขายอ้างเลขใบสั่งขายและส่งครบ"] : []),
      kind === "cash"
        ? `รับเงินในบิล ${total} บาทครบ บิลนี้จึงไม่ขึ้นให้วางบิล`
        : "บิลนี้รับชำระครบ จึงไม่เหลือให้วางบิลซ้ำ",
      `รายงานภาษีขายมีบิลนี้ ภาษี ${formatBaht(deal.vat)} บาท`,
    ],
  };
}

function exampleText({ quantity, vat, discount }: Deal, kind: SaleCase, source: string): string {
  return `ตัวเลขขายจากคู่มือ ${source}: ${quantity} ชิ้น ชิ้นละ ${formatBaht(PRICE)} บาท${discount ? " ลด 5%" : ""} ภาษี ${formatBaht(vat)} บาท`
    + ` · สต็อก ${OPENING_STOCK} ชิ้นและทุนชิ้นละ ${formatBaht(UNIT_COST)} บาทจากตัวอย่างงานคลัง INV-H01 ถึง INV-H06`
    + (startsFromInvoice(kind) ? " ของที่รับคืนใช้ทุนเดิมของบิลขาย" : "")
    + " · ลงบัญชีสต็อกแบบต่อเนื่อง (Perpetual)";
}

/** รับคืนและเพิ่มหนี้เริ่มจากบิลฝึกในคู่มือเสมอ คู่มือไม่ได้ผูกบิลนั้นกับใบสั่งขาย */
export function buildSalesFlow(kind: SaleCase, chosenStart: SalesStart): Flow {
  const start = startsFromInvoice(kind) ? "invoice" : chosenStart;
  const deal = startsFromInvoice(kind) ? PRACTICE : kind === "cash" ? CASH : CREDIT;
  const steps = [
    ...(start === "quotation" ? quotationSteps(deal) : []),
    saleStep(deal, kind, start),
    ...(kind === "billed" || kind === "direct" ? collectSteps(deal, kind) : []),
    ...(startsFromInvoice(kind) ? [returnStep(deal)] : []),
    ...(kind === "debit" ? [debitStep(deal)] : []),
  ];
  const papers = papersUsed(steps, PAPERS);
  steps.push(checkStep(deal, kind, start, papers));
  const goods = goodsFor(kind, Number(deal.quantity));
  return {
    id: `sales-${kind}-${start}`,
    title: "งานขาย",
    guide: { href: MANUAL, text: "ขั้นตอนการขาย" },
    example: exampleText(deal, kind, kind === "debit" ? "SAL-H09 และ SAL-H10" : deal.source),
    opening: { stock: OPENING_STOCK },
    stations: stationsUsed(STATIONS, steps, goods),
    props: [...papers, ...(startsFromInvoice(kind) ? [] : [COINS])],
    goods,
    accounts: ACCOUNTS,
    tiles: tilesFor(kind, start),
    steps,
  };
}
