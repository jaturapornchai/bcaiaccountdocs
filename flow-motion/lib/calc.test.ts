import assert from "node:assert/strict";
import { test } from "node:test";
import { calc, evaluate, running } from "./calc.ts";

test("คิดสูตรตามลำดับ คูณหารก่อนบวกลบ และรองรับวงเล็บกับเปอร์เซ็นต์", () => {
  assert.equal(calc("", "2 + 3 × 4", "ชิ้น").result, 14n);
  assert.equal(calc("", "(2 + 3) × 4", "ชิ้น").result, 20n);
  assert.equal(calc("", "10,000.00 × 7%", "บาท").result, 70000n);
  assert.equal(calc("", "3,600.00 × 10 ÷ 30", "บาท").result, 120000n);
});

test("ปัดครึ่งขึ้นเป็นสตางค์ และบอกค่าก่อนปัดเมื่อมีเศษ", () => {
  const line = calc("", "142.50 × 7%", "บาท");
  assert.equal(line.result, 998n);
  assert.equal(line.before, "9.975");
  assert.equal(calc("", "285.00 × 7%", "บาท").before, undefined);
});

test("ทุนต่อหน่วยที่หารไม่ลงตัวบอกค่าก่อนปัด", () => {
  const line = calc("", "930.00 ÷ 180", "บาทต่อซอง");
  assert.deepEqual([line.result, line.before], [517n, "5.1666…"]);
});

test("0.10 + 0.20 ได้ 0.30 พอดี", () => {
  assert.equal(calc("", "0.10 + 0.20", "บาท").result, 30n);
});

test("สูตรผิดรูปต้องหยุดทันที", () => {
  for (const formula of ["2 +", "2 ? 3", "(2 + 3", "2 3"]) assert.throws(() => evaluate(formula), formula);
  assert.throws(() => calc("", "10 ÷ 3", "ชิ้น"));
  assert.throws(() => calc("", "10.00 ÷ 3", "บาท"));
});

test("ยอดสะสมลงช่องชื่อเดียวกัน ทั้งเพิ่มและลด", () => {
  const down = running("สต็อกในคลัง", 30n, -10n, "ชิ้น");
  assert.deepEqual([down.formula, down.result, down.tile], ["30 − 10", 20n, "สต็อกในคลัง"]);
  assert.equal(running("มูลค่าสินค้า", 100000n, 120000n, "บาท").formula, "1,000.00 + 1,200.00");
});
