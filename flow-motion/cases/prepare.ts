// อ่านหน้ากรณีใช้งานทั้ง 14 ระบบจากคู่มือ แล้วเก็บเป็นไฟล์ให้หน้าเว็บโหลดทีละระบบ
// npm run build และ npm test เรียกให้เอง ฉากจึงใช้ตัวเลขชุดเดียวกับคู่มือเสมอ
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { addVat, readCases } from "./read.ts";
import type { RawVariants } from "./read.ts";
import { SYSTEMS } from "./systems.ts";

const here = import.meta.dirname;
mkdirSync(join(here, "data"), { recursive: true });
let total = 0;
for (const { page } of Object.values(SYSTEMS)) {
  const variants = JSON.parse(readFileSync(join(here, "variants", `${page}.json`), "utf8")) as RawVariants;
  const cases = addVat(readCases(readFileSync(join(here, "..", "..", "flow", `cases-${page}.html`), "utf8")), variants);
  writeFileSync(join(here, "data", `${page}.json`), JSON.stringify(cases));
  total += cases.length;
}
console.log(`เตรียมกรณีใช้งาน ${total} กรณี`);
