import assert from "node:assert/strict";
import { test } from "node:test";
import { accountBalance } from "../lib/results.ts";
import { buildPurchaseFlow } from "./purchase.ts";
import { expectTiles, readManual } from "./testkit.ts";

const ROUTES = ["together", "goodsFirst", "partial", "noInvoice", "cash"] as const;
const EDITIONS = ["standard", "pro"] as const;

for (const route of ROUTES) {
  for (const edition of EDITIONS) {
    const flow = buildPurchaseFlow(route, edition);

    test(`${flow.id}: เมนูเฉพาะ Professional/Enterprise ไม่โผล่ในรุ่น Standard`, () => {
      const menus = flow.steps.map((step) => step.menu?.slice(0, 4));
      const needsOrder = menus.includes("3003");
      for (const menu of ["3001", "3002", "3004"]) assert.equal(menus.includes(menu), edition === "pro" && needsOrder, menu);
    });

    test(`${flow.id}: สั่งซื้อแล้วค้างรับ 10 แต่สต็อกและบัญชียังเป็นศูนย์`, () => {
      if (!flow.steps.some((step) => step.id === "po")) return;
      expectTiles(flow, "po", { ค้างรับ: "10", สต็อกในคลัง: "0", มูลค่าสินค้า: "0.00", จ่ายแล้ว: "0.00" });
    });

    test(`${flow.id}: จบงานแล้วไม่มียอดพักหรือหนี้ค้าง`, () => {
      const [stock, goods, vat, paid] = route === "partial"
        ? ["8", "8,000.00", "560.00", "8,560.00"] : ["10", "10,000.00", "700.00", "10,700.00"];
      expectTiles(flow, "check", { ค้างรับ: "0", สต็อกในคลัง: stock, มูลค่าสินค้า: goods, ภาษีซื้อ: vat, จ่ายแล้ว: paid });
      for (const account of ["payable", "payablePending", "vatPending"]) {
        if (flow.accounts[account]) assert.equal(accountBalance(flow, account, flow.steps.length), 0n, account);
      }
    });
  }
}

test("รับของก่อน: พักหนี้และภาษีไว้ แล้วย้ายเมื่อบิลมาโดยสต็อกไม่เพิ่มซ้ำ", () => {
  const flow = buildPurchaseFlow("goodsFirst", "standard");
  expectTiles(flow, "receive", {
    เจ้าหนี้รอบิล: "10,700.00", ภาษีซื้อรอใบกำกับ: "700.00", เจ้าหนี้การค้า: "0.00", สต็อกในคลัง: "10",
  });
  expectTiles(flow, "bill", {
    เจ้าหนี้รอบิล: "0.00", ภาษีซื้อรอใบกำกับ: "0.00", เจ้าหนี้การค้า: "10,700.00", ภาษีซื้อ: "700.00",
    สต็อกในคลัง: "10", มูลค่าสินค้า: "10,000.00",
  });
});

test("ทยอยรับ: รับ 4 เหลือ 6 ยกเลิก 2 เหลือ 4 แล้วรับครบ", () => {
  const flow = buildPurchaseFlow("partial", "pro");
  expectTiles(flow, "receive", { ค้างรับ: "6", สต็อกในคลัง: "4" });
  expectTiles(flow, "cancel", { ค้างรับ: "4", สต็อกในคลัง: "4" });
  expectTiles(flow, "receive2", { ค้างรับ: "0", สต็อกในคลัง: "8" });
});

test("ยังไม่ได้ใบกำกับ: ภาษีซื้อพักไว้ แล้วย้ายเมื่อได้ใบกำกับโดยหนี้เท่าเดิม", () => {
  const flow = buildPurchaseFlow("noInvoice", "pro");
  expectTiles(flow, "receive", { ภาษีซื้อรอใบกำกับ: "700.00", ภาษีซื้อ: "0.00", เจ้าหนี้การค้า: "10,700.00" });
  expectTiles(flow, "tax-invoice", { ภาษีซื้อรอใบกำกับ: "0.00", ภาษีซื้อ: "700.00", เจ้าหนี้การค้า: "10,700.00" });
});

test("ซื้อสด: จ่ายเงินทันที ไม่มีเจ้าหนี้และไม่มีขั้นจ่ายชำระหนี้", () => {
  const flow = buildPurchaseFlow("cash", "pro");
  expectTiles(flow, "receive", { สต็อกในคลัง: "10", จ่ายแล้ว: "10,700.00" });
  assert.ok(flow.steps.every((step) => step.id !== "pay"));
  assert.ok(flow.tiles.every((tile) => tile.label !== "เจ้าหนี้การค้า"));
});

test("ยอดซื้อตรงกับตัวอย่างในคู่มือจัดซื้อ", () => {
  const manual = readManual("flow/po.html");
  for (const text of ["10,000.00", "700.00", "10,700.00"]) assert.ok(manual.includes(text), text);
});
