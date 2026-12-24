import assert from "node:assert/strict";
import { test } from "node:test";
import { buildSalesFlow } from "./sales.ts";
import { expectTiles, readManual } from "./testkit.ts";

for (const start of ["quotation", "invoice"] as const) {
  test(`ขายเชื่อ เริ่มจาก ${start}: ส่ง 2 ชิ้น ลูกหนี้ 321.00 แล้วรับครบ`, () => {
    for (const kind of ["billed", "direct"] as const) {
      const flow = buildSalesFlow(kind, start);
      expectTiles(flow, "sale", { สต็อกในคลัง: "5", ลูกหนี้การค้า: "321.00", รับเงินแล้ว: "0.00", ยอดขาย: "300.00", ภาษีขาย: "21.00" });
      expectTiles(flow, "check", {
        สต็อกในคลัง: "5", ลูกหนี้การค้า: "0.00", รับเงินแล้ว: "321.00", ต้นทุนขาย: "160.00", กำไรขั้นต้น: "140.00",
      });
    }
  });
  test(`ขายสด เริ่มจาก ${start}: รับ 160.50 ทันทีและไม่มีลูกหนี้`, () => {
    const flow = buildSalesFlow("cash", start);
    expectTiles(flow, "sale", { สต็อกในคลัง: "6", รับเงินแล้ว: "160.50", ภาษีขาย: "10.50" });
    expectTiles(flow, "check", { กำไรขั้นต้น: "70.00" });
    assert.ok(flow.tiles.every((tile) => tile.label !== "ลูกหนี้การค้า"));
  });
}

test("เริ่มจากใบเสนอราคา: สั่งขายแล้วค้างส่ง แต่สต็อกและลูกหนี้ยังไม่ขยับ", () => {
  const flow = buildSalesFlow("billed", "quotation");
  expectTiles(flow, "order-approve", { ค้างส่ง: "2", สต็อกในคลัง: "7", ลูกหนี้การค้า: "0.00", ยอดขาย: "0.00" });
  expectTiles(flow, "sale", { ค้างส่ง: "0" });
});

test("วางบิลไม่ลดลูกหนี้", () => {
  expectTiles(buildSalesFlow("billed", "invoice"), "billing", { ลูกหนี้การค้า: "321.00", รับเงินแล้ว: "0.00" });
});

test("รับคืน: ลดลูกหนี้ 152.48 เหลือ 152.47 และสต็อกกลับมา 1 ชิ้น", () => {
  const flow = buildSalesFlow("return", "invoice");
  expectTiles(flow, "sale", { ลูกหนี้การค้า: "304.95", สต็อกในคลัง: "5" });
  expectTiles(flow, "check", { ลูกหนี้การค้า: "152.47", สต็อกในคลัง: "6", กำไรขั้นต้น: "62.50" });
});

test("เพิ่มหนี้: ต่อจากบิลเดิมเป็น 172.80 โดยสต็อกไม่ขยับ", () => {
  const flow = buildSalesFlow("debit", "invoice");
  expectTiles(flow, "return", { ลูกหนี้การค้า: "152.47", สต็อกในคลัง: "6" });
  expectTiles(flow, "check", { ลูกหนี้การค้า: "172.80", สต็อกในคลัง: "6", ภาษีขาย: "11.30", ยอดขายสุทธิ: "161.50", กำไรขั้นต้น: "81.50" });
});

test("ยอดขายตรงกับตัวอย่างในคู่มืองานขาย", () => {
  const manual = readManual("flow/so.html");
  for (const text of ["321.00", "160.50", "304.95", "152.48", "152.47", "172.80", "20.33"]) assert.ok(manual.includes(text), text);
});
