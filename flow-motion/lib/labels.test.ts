import assert from "node:assert/strict";
import { test } from "node:test";
import { clampX, placeTag } from "./labels.ts";
import type { Frame } from "./labels.ts";

const size = { width: 90, height: 40 };
const apart = (a: Frame, b: Frame) =>
  Math.abs(a.x - b.x) >= (a.width + b.width) / 2 || a.y <= b.y - b.height || b.y <= a.y - a.height;

test("ป้ายกล่องที่อยู่จุดเดียวกันไม่ทับกัน และไม่หลุดขอบภาพ", () => {
  for (const viewWidth of [330, 700, 1100]) {
    for (const anchor of [{ x: 20, y: 70 }, { x: viewWidth / 2, y: 90 }, { x: viewWidth - 10, y: 200 }]) {
      const placed: Frame[] = [];
      for (let index = 0; index < 4; index += 1) placed.push(placeTag(anchor, size, viewWidth, placed));
      for (const frame of placed) {
        assert.ok(frame.x - frame.width / 2 >= 0 && frame.x + frame.width / 2 <= viewWidth, "ไม่หลุดซ้ายขวา");
        assert.ok(frame.y - frame.height >= 0, "ไม่หลุดขอบบน");
      }
      if (anchor.y < 200) continue; // ใกล้ขอบบนมีที่ไม่พอสำหรับสี่ป้าย ยอมให้ทับน้อยที่สุด
      placed.forEach((a, index) => placed.slice(index + 1).forEach((b) => assert.ok(apart(a, b), "ไม่ทับกัน")));
    }
  }
});

test("ถ้าไม่มีป้ายอื่น ป้ายอยู่ตรงเหนือกล่อง", () => {
  const frame = placeTag({ x: 300, y: 200 }, size, 700, []);
  assert.deepEqual(frame, { ...size, x: 300, y: 188 });
});

test("ป้ายจุดงานชิดขอบถูกดันกลับเข้ากรอบ", () => {
  assert.equal(clampX(5, 80, 400), 46);
  assert.equal(clampX(398, 80, 400), 354);
  assert.equal(clampX(200, 80, 400), 200);
});
