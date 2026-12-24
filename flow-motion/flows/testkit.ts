import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { formatBaht, groupDigits } from "../lib/money.ts";
import { tileValue } from "../lib/results.ts";
import type { Flow } from "./types.ts";

/** ยอดทุกช่องหลังจบขั้นที่ชื่อ id ในรูปข้อความเหมือนบนหน้าจอ */
export function after(flow: Flow, id: string): Record<string, string> {
  const position = flow.steps.findIndex((step) => step.id === id) + 1;
  assert.ok(position > 0, `${flow.id} ไม่มีขั้น ${id}`);
  return Object.fromEntries(flow.tiles.map((tile) => {
    const value = tileValue(flow, tile, position);
    return [tile.label, tile.unit === "บาท" ? formatBaht(value) : groupDigits(value)];
  }));
}

/** ตรวจเฉพาะช่องที่ระบุ */
export function expectTiles(flow: Flow, id: string, expected: Record<string, string>): void {
  const result = after(flow, id);
  for (const [label, value] of Object.entries(expected)) assert.equal(result[label], value, `${flow.id} ขั้น ${id} ช่อง ${label}`);
}

/** เนื้อหาคู่มือ ชื่อไฟล์นับจากโฟลเดอร์โปรเจกต์ */
export const readManual = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
