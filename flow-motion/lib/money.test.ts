import assert from "node:assert/strict";
import { test } from "node:test";
import { baht, formatBaht } from "./money.ts";

test("แปลงข้อความเงินเป็นสตางค์และกลับได้ตรง", () => {
  for (const text of ["0.00", "0.05", "700.00", "10700.00", "-1234567.89"]) {
    assert.equal(formatBaht(baht(text)).replaceAll(",", ""), text);
  }
  assert.equal(formatBaht(baht("1234567.89")), "1,234,567.89");
  assert.equal(formatBaht(baht("0.10") + baht("0.20")), "0.30");
});

test("ไม่รับข้อความเงินที่ผิดรูปแบบ", () => {
  for (const text of ["", "1", "1.5", "1,000.00", "abc"]) assert.throws(() => baht(text));
});
