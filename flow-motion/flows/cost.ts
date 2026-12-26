import { calc, running } from "../lib/calc.ts";
import { formatBaht, groupDigits } from "../lib/money.ts";
import { METHODS, SAMPLES } from "./cost-data.ts";
import type { Buy, CostMethod, Period, Posting, Sale, Sample, SampleId } from "./cost-data.ts";
import { papersUsed, stationsUsed, zero } from "./shared.ts";
import type { Calc, Comparison, Flow, GlLine, GoodsDef, PropDef, Station, Step, Tile, Unit } from "./types.ts";

const INDEX = "../costing/itemcalcindex.html";
const CLOSING = "../accounting/periodclose.html#ex-5-1";
const METHOD_IDS = Object.keys(METHODS) as CostMethod[];

/** ชื่อช่องยอด บรรทัดคำนวณอ้างชื่อเดียวกันเพื่อให้ผลลอยไปลงช่องนั้น */
const T = {
  bought: "ยอดซื้อสะสม", stock: "สต็อกในคลัง", value: "มูลค่าสินค้า", card: "มูลค่าในสต็อกการ์ด",
  ledger: "สินค้าคงเหลือในบัญชี", ppv: "ผลต่างราคาซื้อ (PPV)", income: "ยอดขาย", cost: "ต้นทุนขาย", profit: "กำไรขั้นต้น",
};

/** ของหนึ่งชุดที่ซื้อเข้ามา และจำนวนที่ยังเหลือ */
interface Lot { goods: string; name: string; unitCost: bigint; left: bigint }
/** ยอดสะสมระหว่างเดินเรื่อง */
interface Book {
  method: CostMethod; posting: Posting; sample: Sample;
  lots: Lot[]; gaps: bigint[];
  stock: bigint; value: bigint; bought: bigint; income: bigint; cost: bigint;
}

const baseQty = (bill: Buy | Sale) => bill.qty * bill.per;
const billTotal = (bill: Buy | Sale) => bill.qty * bill.price;
const signed = (text: string, value: bigint) => `${value < 0n ? "−" : "+"} ${text}`;
const perUnit = (sample: Sample) => `บาทต่อ${sample.unit}` as Unit;
const sum = (values: bigint[]) => values.reduce((total, value) => total + value, 0n);
/** ทุนที่ติดกับชุดของ เฉลี่ยและมาตรฐานใช้ทุนเดียวกันทุกชิ้น */
const oneCostForAll = (method: CostMethod) => method === "average" || method === "standard";
const ppvOf = ({ method, gaps }: Book) => (method === "standard" ? sum(gaps) : 0n);

/** ผลต่างสะสม เขียนยอดบวกก่อนยอดลบ */
function gapFormula(gaps: bigint[]): string {
  const plus = gaps.filter((gap) => gap > 0n).map(formatBaht).join(" + ");
  return [plus, ...gaps.filter((gap) => gap < 0n).map((gap) => signed(formatBaht(-gap), gap))].join(" ").trim();
}

function convertLine(sample: Sample, bill: Buy | Sale): Calc[] {
  if (bill.unit === sample.unit) return [];
  return [calc(`แปลงหน่วย 1 ${bill.unit} = ${bill.per} ${sample.unit}`, `${bill.qty} × ${bill.per} ÷ 1`, sample.unit)];
}

/** ช่องมูลค่าสต็อก: ต่อเนื่องอยู่ในบัญชี สิ้นงวดอยู่ในสต็อกการ์ด */
const valueTile = ({ posting }: Book) => (posting === "perpetual" ? T.value : T.card);

/** มูลค่าของที่เหลือ คิดจากจำนวนที่เหลือคูณทุน ใช้ทวนกับยอดที่หักลบมา */
function leftFormula(book: Book, before: { stock: bigint; value: bigint }): string {
  const { method, lots, sample, stock } = book;
  if (method === "average") return `${stock} × (${formatBaht(before.value)} ÷ ${before.stock})`;
  if (method === "standard") return `${stock} × ${formatBaht(sample.standard)}`;
  return lots.filter((lot) => lot.left > 0n).map((lot) => `${lot.left} × ${formatBaht(lot.unitCost)}`).join(" + ");
}

/** ป้ายบนกล่องหลังรับเข้า เฉลี่ยและมาตรฐานเปลี่ยนทุนของทุกกล่อง วิธีอื่นทุนติดกับชุด */
function stockTags({ method, lots, sample, stock, value }: Book): Step["tags"] {
  if (!oneCostForAll(method)) return undefined;
  const each = calc("", method === "standard" ? formatBaht(sample.standard) : `${formatBaht(value)} ÷ ${stock}`, perUnit(sample)).result;
  return Object.fromEntries(lots.map((lot) => [lot.goods, [lot.name, formatBaht(each)] as [string, string]]));
}

function buyCalc(book: Book, buy: Buy, lot: Lot): Calc[] {
  const { method, posting, sample } = book;
  const qty = baseQty(buy);
  const paid = billTotal(buy);
  const kept = method === "standard" ? sample.standard * qty : paid;
  const stock = book.stock + qty;
  const lines = [
    ...convertLine(sample, buy),
    calc("มูลค่าที่ซื้อ", `${buy.qty} × ${formatBaht(buy.price)}`, "บาท", T.bought),
    running(T.stock, book.stock, qty, sample.unit),
  ];
  if (method === "standard") lines.push(calc("มูลค่าตามราคามาตรฐาน", `${qty} × ${formatBaht(sample.standard)}`, "บาท"));
  const value = running(valueTile(book), book.value, kept, "บาท");
  lines.push(value);
  if (method === "average") lines.push(calc("ทุนเฉลี่ยใหม่", `${formatBaht(value.result)} ÷ ${stock}`, perUnit(sample)));
  else if (method !== "standard") lines.push(calc(`ทุนของ ${lot.name}`, `${formatBaht(paid)} ÷ ${qty}`, perUnit(sample)));
  else if (posting === "perpetual") {
    lines.push(calc("PPV: ซื้อจริง − มาตรฐาน", `${formatBaht(paid)} − ${formatBaht(kept)}`, "บาท", T.ppv));
    if (book.gaps.length) lines.push(calc("PPV สะสม", gapFormula([...book.gaps, paid - kept]), "บาท", T.ppv));
  }
  return lines;
}

function buyLedger({ method, posting, sample }: Book, buy: Buy): GlLine[] {
  const paid = billTotal(buy);
  const payable: GlLine = { account: "payable", side: "Cr", amount: paid };
  if (posting === "periodic") return [{ account: "purchase", side: "Dr", amount: paid }, payable];
  if (method !== "standard") return [{ account: "goods", side: "Dr", amount: paid }, payable];
  const kept = sample.standard * baseQty(buy);
  const gap = paid - kept;
  const goods: GlLine = { account: "goods", side: "Dr", amount: kept };
  if (gap === 0n) return [goods, payable];
  return gap > 0n
    ? [goods, { account: "ppv", side: "Dr", amount: gap }, payable]
    : [goods, { account: "ppv", side: "Cr", amount: -gap }, payable];
}

function buyStep(book: Book, index: number): Step {
  const { method, posting, sample } = book;
  const buy = sample.buys[index];
  const lot: Lot = { goods: buy.goods, name: sample.names(method)[index], unitCost: billTotal(buy) / baseQty(buy), left: baseQty(buy) };
  const kept = method === "standard" ? sample.standard * lot.left : billTotal(buy);
  const lines = buyCalc(book, buy, lot);
  book.gaps.push(billTotal(buy) - kept);
  book.lots.push(lot);
  book.stock += lot.left;
  book.value += kept;
  book.bought += billTotal(buy);
  const expire = method === "fefo" ? ` หมดอายุ ${buy.expire}` : "";
  return {
    id: `buy${index + 1}`, title: `รับของ ${lot.name}`, menu: "3011 ซื้อสินค้า/ตั้งหนี้ซื้อ",
    manual: `../costing/itemcalc${METHODS[method].page}.html#${sample.anchor}`,
    what: `วันที่ ${buy.date} ซื้อ ${lot.name} จำนวน ${buy.qty} ${buy.unit} ${buy.unit}ละ ${formatBaht(buy.price)} บาท${expire} (${sample.boxNote})`,
    why: posting === "perpetual" ? METHODS[method].buying
      : `ยอดซื้อพักไว้ที่บัญชีซื้อสินค้าก่อน บัญชีสินค้าคงเหลือยังไม่เปลี่ยน ส่วนสต็อกการ์ดคิดทุนตามปกติ: ${METHODS[method].buying}`,
    focus: ["supplier", "warehouse"],
    moves: [{ prop: buy.goods, to: "warehouse", start: 0.2, duration: (index ? 10.2 : 6.8) + (buy.boxes - 1) * 0.6 }],
    quantity: { stock: lot.left, card: kept },
    doc: { flag: 12 },
    calc: lines,
    tags: stockTags(book),
    gl: buyLedger(book, buy),
  };
}

/** ทุนของที่ขาย ปัดครึ่งขึ้นเป็นสตางค์ในขั้นสุดท้ายเท่านั้น */
function costLines(book: Book, lot: Lot, qty: bigint): Calc[] {
  const { method, posting, sample, value, stock } = book;
  const label = posting === "perpetual" ? "ต้นทุนขายของใบนี้" : "ทุนที่ตัดจากสต็อกการ์ด";
  const tile = posting === "perpetual" ? T.cost : undefined;
  if (method === "average") {
    return [
      calc(`ทุนเฉลี่ยต่อ${sample.unit}`, `${formatBaht(value)} ÷ ${stock}`, perUnit(sample)),
      calc(label, `${formatBaht(value)} × ${qty} ÷ ${stock}`, "บาท", tile),
    ];
  }
  const each = method === "standard" ? sample.standard : lot.unitCost;
  return [calc(oneCostForAll(method) ? label : `${label} (ตัด ${lot.name})`, `${qty} × ${formatBaht(each)}`, "บาท", tile)];
}

function profitLine(book: Book): Calc {
  const ppv = ppvOf(book);
  return calc(ppv ? "กำไรหลังหัก PPV" : T.profit, [book.income, book.cost, ...(ppv ? [ppv] : [])].map(formatBaht).join(" − "), "บาท", T.profit);
}

function sellStep(book: Book, index: number): Step {
  const { method, posting, sample } = book;
  const sale = sample.sales[index];
  const lot = book.lots[sale.from[method]];
  const qty = baseQty(sale);
  const income = billTotal(sale);
  const before = { stock: book.stock, value: book.value };
  const costs = costLines(book, lot, qty);
  const cost = costs.at(-1)!.result;
  const perpetual = posting === "perpetual";
  const lines = [
    ...convertLine(sample, sale),
    calc("ยอดขายของใบนี้", `${sale.qty} × ${formatBaht(sale.price)}`, "บาท", T.income),
    ...(index ? [running(T.income, book.income, income, "บาท")] : []),
    running(T.stock, book.stock, -qty, sample.unit),
    ...costs,
    ...(index && perpetual ? [running(T.cost, book.cost, cost, "บาท")] : []),
    running(valueTile(book), book.value, -cost, "บาท"),
  ];
  lot.left -= qty;
  book.stock -= qty;
  book.value -= cost;
  book.income += income;
  book.cost += cost;
  lines.push(calc("ทวนของที่เหลือ", leftFormula(book, before), "บาท"), ...(perpetual ? [profitLine(book)] : []));
  const picked = oneCostForAll(method) ? "วิธีนี้ไม่ดูว่าหยิบกล่องใด" : `ระบบตัดทุนจาก ${lot.name}`;
  return {
    id: `sell${index + 1}`, title: `ส่งของขาย ${sale.qty} ${sale.unit}`, menu: "4013 ขายสินค้า/บริการ",
    manual: `../costing/itemcalc${METHODS[method].page}.html#${sample.anchor}`,
    what: `${sale.date} ขาย ${sale.qty} ${sale.unit} ${sale.unit}ละ ${formatBaht(sale.price)} บาท ${picked}`,
    why: perpetual ? METHODS[method].selling
      : `${METHODS[method].selling} แต่แบบสิ้นงวดยังไม่ลงต้นทุนขายตอนขาย รอคิดครั้งเดียวตอนปิดงวด`,
    focus: ["warehouse", "customer"],
    moves: [{ prop: sale.crate ?? lot.goods, to: "customer", start: sale.crate ? 0.8 : 0.2, duration: index ? 10.2 : 6.8 }],
    quantity: { stock: -qty, card: -cost },
    doc: { flag: 44 },
    calc: lines,
    gl: [
      { account: "receivable", side: "Dr", amount: income },
      { account: "income", side: "Cr", amount: income },
      ...(perpetual ? [
        { account: "cost", side: "Dr", amount: cost },
        { account: "goods", side: "Cr", amount: cost },
      ] satisfies GlLine[] : []),
    ],
  };
}

/** ใบปิดและใบกลับของงวดหนึ่ง */
const closePaper = (index: number, { code }: Period): PropDef =>
  ({ id: `close${index}`, kind: "paper", title: `ปิดงวด ${code}`, code: "JV", color: "#6d5bb5", slot: -0.6, stack: index });
const reversePaper = (index: number, { code }: Period): PropDef =>
  ({ id: `reverse${index}`, kind: "paper", title: `กลับ ${code}`, code: "JVR", color: "#a8622a", slot: 0.55, stack: index });

/** เหตุผลของต้นทุนขายในงวดที่ปิด งวดที่มีแต่ซื้อยังมีต้นทุนขายได้ เมื่อราคาซื้อจริงต่างจากราคามาตรฐาน */
function closeWhy(income: bigint, cost: bigint, { name }: Period): string {
  if (income) return "ซื้อมาเท่าไร หักของที่ยังเหลือ ส่วนที่หายไปคือต้นทุนของที่ขาย ตัวอย่างนี้ไม่มีของยกมา จึงไม่มีบรรทัดตัดยอดต้นงวด";
  if (cost) return `เดือน ${name} ยังไม่ได้ขาย ต้นทุนขาย ${formatBaht(cost)} บาทคือผลต่างระหว่างราคาซื้อจริงกับราคามาตรฐาน เพราะแบบสิ้นงวดไม่แยกผลต่างนี้ออกมา`;
  return `เดือน ${name} มีแต่ซื้อ ยังไม่ได้ขาย ของที่ซื้อทั้งหมดจึงยังเป็นสินค้าคงเหลือ และต้นทุนขายเป็นศูนย์`;
}

/** ยอดสะสมที่งวดก่อนลงไปแล้ว */
interface Closed { cost: bigint; profit: bigint }

/** ปิดงวด: ต้นทุนขาย = ต้นงวด + ซื้อสุทธิ − ปลายงวด ตัวอย่างนี้ไม่มีของยกมาต้นปี */
function closeStep(book: Book, period: Period, index: number, closed: Closed): Step {
  const { value, bought, income } = book;
  const cost = calc("ต้นงวด + ซื้อ − ปลายงวด", `${formatBaht(zero)} + ${formatBaht(bought)} − ${formatBaht(value)}`, "บาท", T.cost);
  const profit = income || cost.result ? [calc("ยอดขาย − ต้นทุนขาย", `${formatBaht(income)} − ${formatBaht(cost.result)}`, "บาท", T.profit)] : [];
  return {
    id: `close${index + 1}`, title: `ปิดงวด ${period.name}`, manual: CLOSING,
    what: `${period.closed} ออกใบ JV-COGS-M${period.code} นำมูลค่าในสต็อกการ์ด ${formatBaht(value)} บาทเข้าบัญชีสินค้าคงเหลือ แล้วจึงรู้ต้นทุนขาย`,
    why: closeWhy(income, cost.result, period),
    focus: ["warehouse", "accounting"],
    moves: [{ prop: `close${index}`, to: "accounting", start: 0.2, duration: 1.9 }],
    quantity: { cogs: cost.result - closed.cost, profit: income - cost.result - closed.profit },
    calc: [running(T.ledger, 0n, value, "บาท"), cost, ...profit],
    gl: [{ account: "goods", side: "Dr", amount: value }, { account: "change", side: "Cr", amount: value }],
  };
}

function reverseStep({ value }: Book, period: Period, index: number): Step {
  return {
    id: `reverse${index + 1}`, title: `กลับรายการ ${period.next}`, manual: CLOSING,
    what: `${period.reversed} ออกใบ JVR-COGS-M${period.code} กลับทุกบรรทัดของใบปิดงวด ${period.name} ให้บัญชีกลับไปเหมือนก่อนปิด`,
    why: `สิ้นเดือน ${period.next} จะได้คิดยอดสะสมจากต้นปีใหม่ทั้งก้อนโดยไม่นับซ้ำ ของในคลังไม่ได้ขยับ เปลี่ยนเฉพาะบัญชี`,
    focus: ["accounting"],
    moves: [{ prop: `reverse${index}`, to: "accounting", start: 0.2, duration: 1.9 }],
    calc: [running(T.ledger, value, -value, "บาท")],
    gl: [{ account: "change", side: "Dr", amount: value }, { account: "goods", side: "Cr", amount: value }],
  };
}

interface Outcome { bought: bigint; ppv: bigint; cost: bigint; profit: bigint; left: bigint; steps: Step[] }

/** เดินเอกสารทั้งชุดตามวิธีที่เลือก แล้วคืนทั้งขั้นตอนและยอดจบ */
export function outcome(method: CostMethod, sampleId: SampleId, posting: Posting): Outcome {
  const sample = SAMPLES[sampleId];
  const book: Book = { method, posting, sample, lots: [], gaps: [], stock: 0n, value: 0n, bought: 0n, income: 0n, cost: 0n };
  const periods = posting === "periodic" ? sample.periods : [];
  let closed: Closed = { cost: 0n, profit: 0n };
  const close = (after: Period["after"]) => periods.flatMap((period, index) => {
    if (period.after !== after) return [];
    const steps = [closeStep(book, period, index, closed), reverseStep(book, period, index)];
    const cost = book.bought - book.value;
    closed = { cost, profit: book.income - cost };
    return steps;
  });
  const steps = [
    ...sample.buys.map((_, index) => buyStep(book, index)), ...close("buying"),
    ...sample.sales.map((_, index) => sellStep(book, index)), ...close("selling"),
  ];
  const ppv = ppvOf(book);
  // แบบสิ้นงวดไม่แยก PPV ผลต่างราคาซื้อจึงรวมอยู่ในต้นทุนขาย
  const cost = posting === "periodic" ? book.bought - book.value : book.cost;
  const profit = book.income - cost - (posting === "periodic" ? 0n : ppv);
  return { bought: book.bought, ppv: posting === "periodic" ? 0n : ppv, cost, profit, left: book.value, steps };
}

function compareTable(current: CostMethod, sample: SampleId, posting: Posting): Comparison {
  const periodic = posting === "periodic";
  return {
    head: periodic
      ? ["วิธีคิดต้นทุน", "ซื้อ", "ปลายงวด", "ต้นทุนขาย", "กำไร"]
      : ["วิธีคิดต้นทุน", "ต้นทุนขาย", "PPV", "กำไร", "คงเหลือ"],
    rows: METHOD_IDS.map((method) => {
      const { bought, cost, ppv, profit, left } = outcome(method, sample, posting);
      const values = periodic ? [bought, left, cost, profit] : [cost, ppv, profit, left];
      return { name: METHODS[method].name, cells: values.map(formatBaht), current: method === current };
    }),
  };
}

function compareStep(method: CostMethod, sampleId: SampleId, posting: Posting, result: Outcome): Step {
  const { bought, cost, left, ppv } = result;
  const sample = SAMPLES[sampleId];
  const manual = sampleId === "single" ? `${INDEX}#compare-all` : `../costing/itemcalc${METHODS[method].page}.html#${sample.anchor}`;
  return {
    id: "compare", title: "เทียบ 6 วิธี", manual,
    what: "ซื้อและขายชุดเดียวกัน แต่คิดต้นทุนต่างวิธี ดูว่าต้นทุนขาย กำไร และมูลค่าคงเหลือต่างกันเท่าไร",
    why: posting === "perpetual"
      ? `ทุกวิธีรวมกลับมาได้ ${formatBaht(bought)} บาทเท่ายอดซื้อจริง ต่างกันแค่ทุนอยู่ในงวดนี้หรือยกไปงวดหน้า`
      : "ยอดซื้อเท่ากันทุกวิธี ต้นทุนขายต่างกันเพราะมูลค่าปลายงวดต่างกัน วิธีมาตรฐานแบบสิ้นงวดรวมผลต่างราคาซื้อไว้ในต้นทุนขายแล้ว",
    focus: [],
    moves: [],
    calc: [
      calc("ยอดซื้อจริงทั้งหมด", sample.buys.map((buy) => formatBaht(billTotal(buy))).join(" + "), "บาท", T.bought),
      calc(`ต้นทุนขาย + คงเหลือ${ppv ? " + PPV" : ""}`, [cost, left, ...(ppv ? [ppv] : [])].map(formatBaht).join(" + "), "บาท"),
    ],
    compare: compareTable(method, sampleId, posting),
  };
}

const STATIONS: Station[] = [
  { id: "supplier", name: "ผู้ขาย", x: -4.7, z: -9.4, kind: "factory", color: "#8a6a3f" },
  { id: "warehouse", name: "คลังสินค้า", x: 0, z: 2.2, kind: "warehouse", color: "#0f766e" },
  { id: "customer", name: "ลูกค้า", x: 4.7, z: -9.4, kind: "shop", color: "#3b6ea8" },
  { id: "accounting", name: "ฝ่ายบัญชี", x: 9.2, z: 2.2, kind: "ledger", color: "#b4536a" },
];

const ACCOUNTS: Flow["accounts"] = {
  goods: { name: "สินค้าคงเหลือ", code: "1131-00", normal: "Dr" },
  purchase: { name: "ซื้อสินค้า", code: "5111-00", normal: "Dr" },
  payable: { name: "เจ้าหนี้การค้า", code: "2111-00", normal: "Cr" },
  receivable: { name: "ลูกหนี้การค้า", normal: "Dr" },
  income: { name: "รายได้จากการขายสินค้า", normal: "Cr" },
  cost: { name: "ต้นทุนขาย", normal: "Dr" },
  change: { name: "ต้นทุนขาย — เปลี่ยนแปลงสินค้าคงเหลือ", normal: "Dr" },
  ppv: { name: "ผลต่างราคาซื้อ (PPV)", normal: "Dr" },
};

function tilesFor(method: CostMethod, sample: Sample, posting: Posting): Tile[] {
  const perpetual = posting === "perpetual";
  const standard = method === "standard";
  const income: Tile = { label: T.income, column: "ยอดขาย", hint: "รายได้จากการขาย", unit: "บาท", from: "warehouse", source: { plus: ["income"] } };
  const stock: Tile = { label: T.stock, column: "สต็อก", hint: "จำนวนที่เหลือในคลัง", unit: sample.unit, from: "warehouse", source: { quantity: "stock" } };
  const bought: Tile = {
    label: T.bought, column: "ซื้อ", hint: "มูลค่าของที่ซื้อเข้ามาตามบิล", unit: "บาท", from: "warehouse",
    source: { plus: [perpetual ? "payable" : "purchase"] },
  };
  if (!perpetual) {
    return [
      bought, stock,
      { label: T.card, column: "การ์ด", hint: "ทุนของที่ยังเหลือ คิดทุกครั้งที่ของเข้าออก", unit: "บาท", from: "warehouse", source: { quantity: "card" } },
      { label: T.ledger, column: "ในบัญชี", hint: "เปลี่ยนเฉพาะวันปิดงวดและวันกลับรายการ", unit: "บาท", from: "accounting", source: { plus: ["goods"] } },
      income,
      { label: T.cost, column: "ต้นทุน", hint: "ยังไม่รู้จนกว่าจะปิดงวด", unit: "บาท", from: "accounting", source: { quantity: "cogs" } },
      { label: T.profit, column: "กำไร", hint: "ยังไม่รู้จนกว่าจะปิดงวด", unit: "บาท", from: "accounting", source: { quantity: "profit" } },
    ];
  }
  const ppv: Tile = { label: T.ppv, column: "PPV", hint: "ซื้อแพงกว่ามาตรฐานเป็นบวก ถูกกว่าเป็นลบ", unit: "บาท", from: "warehouse", source: { plus: ["ppv"] } };
  return [
    bought, stock,
    { label: T.value, column: "มูลค่า", hint: "ทุนของสินค้าที่ยังไม่ขาย", unit: "บาท", from: "warehouse", source: { plus: ["goods"] } },
    ...(standard ? [ppv] : []),
    income,
    { label: T.cost, column: "ต้นทุน", hint: "ทุนของสินค้าที่ขายออกไป", unit: "บาท", from: "warehouse", source: { plus: ["cost"] } },
    {
      label: T.profit, column: "กำไร", unit: "บาท", from: "warehouse", source: { plus: ["income"], minus: ["cost", ...(standard ? ["ppv"] : [])] },
      hint: standard ? "ยอดขาย หักต้นทุนขายและผลต่างราคาซื้อ" : "ยอดขายหักต้นทุนขาย",
    },
  ];
}

/** ของในฉาก: ชุดที่ซื้อมาจากผู้ขาย และลังแบ่งขายที่คลังแกะมาบรรจุตอนส่ง */
function goodsFor(method: CostMethod, sample: Sample): GoodsDef[] {
  const names = sample.names(method);
  const lots = sample.buys.map((buy, index): GoodsDef => {
    const price = formatBaht(billTotal(buy) / baseQty(buy));
    return {
      id: buy.goods, origin: "supplier", boxes: buy.boxes, shelf: index * 4, yard: (sample.buys.length - 1 - index) * 2,
      tag: method === "fefo" ? [`${names[index]} · ${price}`, buy.expire] : [names[index], price],
    };
  });
  const crates = sample.sales.flatMap((sale, index): GoodsDef[] => (sale.crate
    ? [{ id: sale.crate, origin: "warehouse", boxes: 1, shelf: 9 - index, yard: index * 2, packed: true, tag: ["แบ่งขาย", `${groupDigits(baseQty(sale))} ${sample.unit}`] }]
    : []));
  return [...lots, ...crates];
}

export function buildCostFlow(method: CostMethod, sampleId: SampleId = "single", posting: Posting = "perpetual"): Flow {
  const sample = SAMPLES[sampleId];
  const result = outcome(method, sampleId, posting);
  const steps = [...result.steps, compareStep(method, sampleId, posting, result)];
  const goods = goodsFor(method, sample);
  const papers = Object.fromEntries(sample.periods.flatMap((period, index) =>
    [closePaper(index, period), reversePaper(index, period)].map((paper) => [paper.id, paper])));
  const standard = method === "standard" ? ` · ราคามาตรฐาน${sample.unit}ละ ${formatBaht(sample.standard)} บาท` : "";
  return {
    id: `cost-${method}-${sampleId}-${posting}`,
    title: "การคำนวณต้นทุน",
    guide: { href: `../costing/itemcalc${METHODS[method].page}.html`, text: `วิธี${METHODS[method].name}` },
    example: `${sample.example}${standard} · ไม่รวมภาษีมูลค่าเพิ่ม`,
    stations: stationsUsed(STATIONS, steps, goods),
    props: papersUsed(steps, papers),
    goods,
    accounts: ACCOUNTS,
    tiles: tilesFor(method, sample, posting),
    steps,
  };
}
