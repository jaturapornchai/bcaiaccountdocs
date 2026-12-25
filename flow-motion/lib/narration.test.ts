import assert from "node:assert/strict";
import { test } from "node:test";
import { allLines, spoken, thaiNumber, voiceFile } from "./narration.ts";

test("ตัวเลขอ่านเป็นคำไทยถูกต้อง", () => {
  const cases: [bigint, string][] = [
    [0n, "ศูนย์"], [1n, "หนึ่ง"], [10n, "สิบ"], [11n, "สิบเอ็ด"], [20n, "ยี่สิบ"], [21n, "ยี่สิบเอ็ด"], [101n, "หนึ่งร้อยเอ็ด"],
    [321n, "สามร้อยยี่สิบเอ็ด"], [2569n, "สองพันห้าร้อยหกสิบเก้า"], [10700n, "หนึ่งหมื่นเจ็ดร้อย"], [1000001n, "หนึ่งล้านเอ็ด"],
  ];
  for (const [value, words] of cases) assert.equal(thaiNumber(value), words);
});

test("เงิน วันที่ เปอร์เซ็นต์ และรหัสอ่านออกเสียงได้", () => {
  assert.equal(spoken("เป็นหนี้ 160.50 บาท ลด 5%"), "เป็นหนี้หนึ่งร้อยหกสิบบาทห้าสิบสตางค์ ลดห้าเปอร์เซ็นต์");
  assert.equal(spoken("กลับเป็น 0.00 และเงินเข้า 0.25 บาท"), "กลับเป็นศูนย์บาท และเงินเข้ายี่สิบห้าสตางค์");
  assert.equal(spoken("31/01/69 ออกใบ JV-COGS-M6901"), "วันที่ สามสิบเอ็ด มกราคม สองพันห้าร้อยหกสิบเก้า ออกใบ ปิดงวด");
  assert.equal(spoken("รับ 24 ชิ้น ชิ้นละ 1.00 บาท"), "รับยี่สิบสี่ชิ้น ชิ้นละหนึ่งบาท");
  assert.equal(spoken("28 ม.ค. ซื้อ L1 (1 กล่องในภาพแทน 10 ชิ้น)"), "ยี่สิบแปด มกราคม ซื้อ L หนึ่ง");
});

test("ทุกประโยคไม่มีตัวเลข วงเล็บ หรือสัญลักษณ์เหลือให้อ่านผิด", () => {
  for (const line of allLines()) assert.match(spoken(line), /^[\u0E00-\u0E7FA-Za-z ,]+$/, line);
});

test("แต่ละประโยคได้ชื่อไฟล์ไม่ซ้ำกัน", () => {
  const files = allLines().map(voiceFile);
  assert.equal(new Set(files).size, files.length);
  for (const file of files) assert.match(file, /^[0-9a-f]{16}$/);
});
