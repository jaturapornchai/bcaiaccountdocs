import { buildCostFlow } from "./cost.ts";
import { METHODS } from "./cost-data.ts";
import type { CostMethod, Posting, SampleId } from "./cost-data.ts";
import { buildPurchaseFlow } from "./purchase.ts";
import type { Edition, PurchaseRoute } from "./purchase.ts";
import { buildSalesFlow, startsFromInvoice } from "./sales.ts";
import type { SaleCase, SalesStart } from "./sales.ts";
import type { Flow } from "./types.ts";

export type Selection =
  | { job: "purchase"; kind: PurchaseRoute }
  | { job: "sales"; kind: SaleCase }
  | { job: "cost"; kind: CostMethod };
export type Job = Selection["job"];
/** ทางเลือกย่อยที่ใช้ได้กับทุกแบบของงานนั้น */
export interface Variant { edition: Edition; start: SalesStart; sample: SampleId; posting: Posting }
export const FIRST_VARIANT: Variant = { edition: "pro", start: "quotation", sample: "single", posting: "perpetual" };

const PURCHASE: Record<PurchaseRoute, string> = {
  together: "ได้ของพร้อมบิล", goodsFirst: "รับของก่อน บิลมาทีหลัง", partial: "ทยอยรับ ยกเลิกบางส่วน",
  noInvoice: "ยังไม่ได้ใบกำกับภาษี", cash: "ซื้อสด",
};
const SALES: Record<SaleCase, string> = {
  billed: "ขายเชื่อ วางบิลก่อน", direct: "ขายเชื่อ รับชำระเลย", cash: "ขายสด",
  return: "รับคืน ลดหนี้", debit: "เพิ่มหนี้ ราคาผิด",
};

/** แบบที่เลือกได้ของแต่ละงาน แบบแรกคือแบบที่เปิดมาเจอ */
export const JOBS: Record<Job, { name: string; label: string; kinds: Record<string, string> }> = {
  purchase: { name: "งานซื้อ", label: "แบบ", kinds: PURCHASE },
  sales: { name: "งานขาย", label: "แบบ", kinds: SALES },
  cost: {
    name: "คำนวณต้นทุน", label: "วิธี",
    kinds: Object.fromEntries(Object.entries(METHODS).map(([id, method]) => [id, method.name])),
  },
};

/** อ่านแบบที่เลือกจากท้าย URL เช่น #cost/fifo ค่าที่ไม่รู้จักใช้แบบแรกของงาน */
export function readSelection(hash: string): Selection {
  const [job, kind] = hash.replace(/^#/, "").split("/");
  const found = Object.hasOwn(JOBS, job) ? (job as Job) : "purchase";
  const { kinds } = JOBS[found];
  return { job: found, kind: Object.hasOwn(kinds, kind ?? "") ? kind : Object.keys(kinds)[0] } as Selection;
}

export function buildFlow(selection: Selection, { edition, start, sample, posting }: Variant): Flow {
  if (selection.job === "cost") return buildCostFlow(selection.kind, sample, posting);
  if (selection.job === "sales") return buildSalesFlow(selection.kind, start);
  return buildPurchaseFlow(selection.kind, edition);
}

type Group = keyof Variant;
/** ทางเลือกย่อยของแต่ละงาน ใช้ทั้งปุ่มบนจอ เสียงบรรยาย และชุดทดสอบ */
export const GROUPS: { [K in Group]: { label: string; options: { value: Variant[K]; text: string }[] } } = {
  edition: { label: "รุ่น", options: [{ value: "standard", text: "Standard" }, { value: "pro", text: "Professional / Enterprise" }] },
  start: { label: "เริ่มจาก", options: [{ value: "quotation", text: "ใบเสนอราคา" }, { value: "invoice", text: "เปิดบิลเลย" }] },
  sample: { label: "หน่วยนับ", options: [{ value: "single", text: "หน่วยเดียว" }, { value: "multi", text: "หลายหน่วย" }] },
  posting: {
    label: "ลงบัญชีสินค้า",
    options: [{ value: "perpetual", text: "ต่อเนื่อง (Perpetual)" }, { value: "periodic", text: "สิ้นงวด (Periodic)" }],
  },
};

/** ทางเลือกย่อยที่มีผลกับแบบนี้จริง */
export function groupsFor({ job, kind }: Selection): Group[] {
  if (job === "purchase") return ["edition"];
  if (job === "sales") return startsFromInvoice(kind) ? [] : ["start"];
  return ["sample", "posting"];
}

const variants = (selection: Selection): Variant[] =>
  groupsFor(selection).reduce<Variant[]>((made, group) =>
    made.flatMap((variant) => GROUPS[group].options.map(({ value }) => ({ ...variant, [group]: value }))), [FIRST_VARIANT]);

/** ทุกเคสที่ผู้ชมเลือกได้ ใช้กับชุดทดสอบ */
export const allFlows: Flow[] = Object.entries(JOBS).flatMap(([job, { kinds }]) =>
  Object.keys(kinds).flatMap((kind) => {
    const selection = readSelection(`#${job}/${kind}`);
    return variants(selection).map((variant) => buildFlow(selection, variant));
  }));
