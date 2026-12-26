import assert from "node:assert/strict";
import { test } from "node:test";
import { formatBaht } from "../lib/money.ts";
import { buildCostFlow, outcome } from "./cost.ts";
import { METHODS, SAMPLES } from "./cost-data.ts";
import type { CostMethod } from "./cost-data.ts";
import { expectTiles, readManual } from "./testkit.ts";

/** แถวของตารางแรกหลังหัวข้อที่ระบุในคู่มือ ตัดเหลือข้อความล้วน */
function manualRows(file: string, anchor: string): string[] {
  const page = readManual(file);
  const start = page.indexOf(`id="${anchor}"`);
  assert.ok(start > 0, `${file}#${anchor}`);
  return page.slice(start).split("<table")[1].split("</table>")[0]
    .split("<tr").map((row) => row.replace(/<[^>]*>/g, " ").replace(/\s+/g, " "));
}
const has = (row: string | undefined, values: string[], where: string) => {
  assert.ok(row, where);
  for (const value of values) assert.ok(row.split(" ").includes(value), `${where}: ไม่พบ ${value}`);
};
const IDS = Object.keys(METHODS) as CostMethod[];

const compareRows = manualRows("costing/itemcalcindex.html", "compare-all");
const SINGLE: Record<CostMethod, [name: string, cost: string, profit: string, left: string]> = {
  average: ["1. Moving Average", "1,200.00", "600.00", "2,400.00"],
  fifo: ["2. FIFO", "1,000.00", "800.00", "2,600.00"],
  lot: ["3. Custom Lot", "1,200.00", "600.00", "2,400.00"],
  fefo: ["4. FEFO", "1,400.00", "400.00", "2,200.00"],
  serial: ["5. Identified Serial", "1,200.00", "600.00", "2,400.00"],
  standard: ["6. Standard Cost", "1,150.00", "500.00", "2,300.00"],
};
/** ต้นทุนและยอดคงเหลือของใบขาย 2 ใบ ในตัวอย่างที่ 3 ของหน้าคู่มือแต่ละวิธี */
const MULTI: Record<CostMethod, [cost1: string, left1: string, cost2: string, left2: string]> = {
  average: ["124.00", "806.00", "31.00", "775.00"],
  fifo: ["120.00", "810.00", "30.00", "780.00"],
  lot: ["132.00", "798.00", "30.00", "768.00"],
  fefo: ["132.00", "798.00", "33.00", "765.00"],
  serial: ["120.00", "810.00", "30.00", "780.00"],
  standard: ["120.00", "780.00", "30.00", "750.00"],
};

for (const method of IDS) {
  test(`${method} หน่วยเดียว: ต้นทุนขาย กำไร และคงเหลือตรงกับตารางในคู่มือ`, () => {
    const [name, cost, profit, left] = SINGLE[method];
    const row = compareRows.find((text) => text.includes(name));
    assert.ok(row, name);
    for (const value of [cost, profit, left, "3,600.00"]) assert.ok(row.includes(value), `${name}: ${value}`);
    expectTiles(buildCostFlow(method), "compare", {
      ต้นทุนขาย: cost, กำไรขั้นต้น: profit, มูลค่าสินค้า: left, สต็อกในคลัง: "20", ยอดซื้อสะสม: "3,600.00", ยอดขาย: "1,800.00",
    });
  });

  test(`${method} หลายหน่วย: ทุนทุกใบตรงกับตัวอย่างที่ 3 ในคู่มือ`, () => {
    const rows = manualRows(`costing/itemcalc${METHODS[method].page}.html`, "ex-3");
    const find = (doc: string) => rows.find((row) => row.includes(doc));
    const [cost1, left1, cost2, left2] = MULTI[method];
    has(find("PU6902-011"), ["24/2/69", "120", "600.00"], "ซื้อครั้งที่ 1");
    has(find("PU6902-019"), ["27/2/69", "60", "180"], "ซื้อครั้งที่ 2");
    has(find("IV6903-001"), ["1/3/69", "24", cost1, "156", left1], "ขาย 2 โหล");
    has(find("IV6903-004"), ["5/3/69", "6", cost2, "150", left2], "ขาย 6 ซอง");
    const flow = buildCostFlow(method, "multi");
    expectTiles(flow, "sell1", { ต้นทุนขาย: cost1, มูลค่าสินค้า: left1, สต็อกในคลัง: "156", ยอดขาย: "160.00" });
    expectTiles(flow, "sell2", { มูลค่าสินค้า: left2, สต็อกในคลัง: "150", ยอดขาย: "202.00", ยอดซื้อสะสม: "930.00" });
    // สต็อกการ์ดของแบบสิ้นงวดต้องเดินเท่ากับแบบต่อเนื่องทุกใบ
    const periodic = buildCostFlow(method, "multi", "periodic");
    expectTiles(periodic, "sell1", { มูลค่าในสต็อกการ์ด: left1 });
    expectTiles(periodic, "sell2", { มูลค่าในสต็อกการ์ด: left2 });
  });

  test(`${method} สิ้นงวด: ต้นทุนขายรู้ตอนปิดงวด และเท่ากับซื้อหักปลายงวด`, () => {
    for (const [sample, bought] of [["single", 360000n], ["multi", 93000n]] as const) {
      const flow = buildCostFlow(method, sample, "periodic");
      const left = sample === "single" ? SINGLE[method][3] : MULTI[method][3];
      const last = SAMPLES[sample].periods.length;
      const cost = formatBaht(bought - BigInt(left.replace(/[,.]/g, "")));
      // ก่อนปิดงวดสุดท้ายมีต้นทุนได้เฉพาะของงวดที่ปิดไปแล้ว คือผลต่างราคาซื้อเดือนกุมภาพันธ์ของวิธีมาตรฐาน
      const early = method === "standard" && sample === "multi";
      expectTiles(flow, `sell${SAMPLES[sample].sales.length}`, {
        ต้นทุนขาย: early ? "30.00" : "0.00", กำไรขั้นต้น: early ? "-30.00" : "0.00",
      });
      const { profit } = outcome(method, sample, "periodic");
      expectTiles(flow, `close${last}`, { สินค้าคงเหลือในบัญชี: left, ต้นทุนขาย: cost, กำไรขั้นต้น: formatBaht(profit) });
      expectTiles(flow, `reverse${last}`, { สินค้าคงเหลือในบัญชี: "0.00", มูลค่าในสต็อกการ์ด: left });
    }
  });
}

test("ปิดงวดที่มีแต่ซื้อ: คำอธิบายตรงกับต้นทุนขายที่คำนวณได้", () => {
  for (const method of IDS) {
    const { why } = buildCostFlow(method, "multi", "periodic").steps.find((step) => step.id === "close1")!;
    if (method === "standard") assert.match(why, /ต้นทุนขาย 30\.00 บาทคือผลต่างระหว่างราคาซื้อจริงกับราคามาตรฐาน/);
    else assert.match(why, /ต้นทุนขายเป็นศูนย์/);
  }
});

test("ใบปิดงวดและใบกลับรายการใช้เลขและวันที่ตามคู่มือปิดงวด", () => {
  const rows = manualRows("accounting/periodclose.html", "ex-5-1").join(" ");
  const codes = (sample: "single" | "multi") => buildCostFlow("average", sample, "periodic").steps
    .filter((step) => /^(close|reverse)/.test(step.id)).map((step) => step.what.match(/JVR?-COGS-M\d+/)?.[0]);
  assert.deepEqual(codes("single"), ["JV-COGS-M6901", "JVR-COGS-M6901"]);
  assert.deepEqual(codes("multi"), ["JV-COGS-M6902", "JVR-COGS-M6902", "JV-COGS-M6903", "JVR-COGS-M6903"]);
  const page = readManual("accounting/periodclose.html");
  for (const code of ["JV-COGS-M6901", "JVR-COGS-M6901"]) assert.ok(page.includes(code), code);
  assert.ok(rows.length > 0);
});

test("ต้นทุนมาตรฐาน: ผลต่างราคาซื้อเปลี่ยนตามรอบ แล้วรวมเป็น 150.00", () => {
  const flow = buildCostFlow("standard");
  const label = "ผลต่างราคาซื้อ (PPV)";
  expectTiles(flow, "buy1", { [label]: "-150.00", มูลค่าสินค้า: "1,150.00" });
  expectTiles(flow, "buy2", { [label]: "-100.00", มูลค่าสินค้า: "2,300.00" });
  expectTiles(flow, "buy3", { [label]: "150.00", มูลค่าสินค้า: "3,450.00" });
  expectTiles(buildCostFlow("standard", "multi"), "buy2", { [label]: "30.00", มูลค่าสินค้า: "900.00" });
});

test("ตารางเทียบทุกวิธีรวมกลับเป็นยอดซื้อจริง และเน้นวิธีที่เลือกแถวเดียว", () => {
  const satang = (text: string) => BigInt(text.replace(/[,.]/g, ""));
  for (const [sample, bought] of [["single", 360000n], ["multi", 93000n]] as const) {
    const { compare } = buildCostFlow("fifo", sample).steps.at(-1)!;
    for (const { name, cells } of compare!.rows) {
      const [cost, ppv, , left] = cells.map(satang);
      assert.equal(cost + ppv + left, bought, name);
    }
    const periodic = buildCostFlow("fifo", sample, "periodic").steps.at(-1)!;
    for (const { name, cells } of periodic.compare!.rows) {
      const [all, left, cost] = cells.map(satang);
      assert.equal(all, bought, name);
      assert.equal(cost + left, bought, name);
    }
    assert.deepEqual(compare!.rows.filter((row) => row.current).map((row) => row.name), [METHODS.fifo.name]);
  }
});
