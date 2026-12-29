// อ่านหน้ากรณีใช้งานทั้ง 14 ระบบจากคู่มือ แล้วเก็บเป็นไฟล์ให้หน้าเว็บโหลดทีละระบบ
// npm run build และ npm test เรียกให้เอง ฉากจึงใช้ตัวเลขชุดเดียวกับคู่มือเสมอ
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DocStatus, FlowDoc } from "../lib/chart.ts";
import type { GivenCosts } from "../lib/costs.ts";
import { addStatus, addVat, readCases } from "./read.ts";
import type { RawVariants } from "./read.ts";
import { SYSTEMS } from "./systems.ts";

const here = import.meta.dirname;
mkdirSync(join(here, "data"), { recursive: true });
let total = 0;
const status = JSON.parse(readFileSync(join(here, "variants", "status.json"), "utf8")) as Record<string, DocStatus>;
const costs = JSON.parse(readFileSync(join(here, "variants", "costs.json"), "utf8")) as Record<string, GivenCosts>;
const flows = JSON.parse(readFileSync(join(here, "variants", "flows.json"), "utf8")) as Record<string, FlowDoc[]>;
for (const { page } of Object.values(SYSTEMS)) {
  const variants = JSON.parse(readFileSync(join(here, "variants", `${page}.json`), "utf8")) as RawVariants;
  const cases = addVat(addStatus(readCases(readFileSync(join(here, "..", "..", "flow", `cases-${page}.html`), "utf8")), status, costs, flows), variants);
  writeFileSync(join(here, "data", `${page}.json`), JSON.stringify(cases));
  total += cases.length;
}
console.log(`เตรียมกรณีใช้งาน ${total} กรณี`);
