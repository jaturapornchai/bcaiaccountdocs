import assert from "node:assert/strict";
import { test } from "node:test";
import { allFlows } from "../flows/cases.ts";
import { stepLength } from "./motion.ts";
import { tileChange } from "./results.ts";
import { opening, playFor, playLength, readReveal, revealCues } from "./reveal.ts";

test("ทุกยอดที่เปลี่ยน ทุกบรรทัดคำนวณ และทุกบรรทัดบัญชีถูกเผยครั้งเดียว", () => {
  for (const flow of allFlows) {
    flow.steps.forEach((step, index) => {
      const cues = revealCues(flow, index + 1);
      const found = (kind: string) => cues.flatMap((cue) => (cue.kind === kind && "index" in cue ? [cue.index] : [])).sort((a, b) => a - b);
      const changed = flow.tiles.flatMap((tile, tileIndex) => (tileChange(flow, tile, index + 1) ? [tileIndex] : []));
      const lines = step.gl ?? step.checks ?? step.compare?.rows ?? [];
      const name = `${flow.id} ${step.id}`;
      assert.deepEqual(found("tile"), changed, name);
      assert.deepEqual(found("calc"), (step.calc ?? []).map((_, line) => line), name);
      assert.deepEqual(found("line"), lines.map((_, line) => line), name);
      // ตารางทุกขั้นอยู่เหนือรายการบัญชี จึงเผยหลังยอด และก่อนบรรทัดบัญชี
      const kinds = cues.map((cue) => cue.kind);
      const table = kinds.indexOf("history");
      assert.equal(table, kinds.lastIndexOf("history"), name);
      assert.ok(kinds.every((kind, at) => (["calc", "tile"].includes(kind) ? at < table : kind === "history" || at > table)), name);
    });
  }
});

test("จังหวะเดินหน้าอย่างเดียว และทั้งขั้นยาวไม่เกิน 30 วินาที", () => {
  for (const flow of allFlows) {
    flow.steps.forEach((step, index) => {
      const times = revealCues(flow, index + 1).map((cue) => cue.at);
      assert.deepEqual(times, times.toSorted((a, b) => a - b), step.id);
      const length = playLength(flow, index + 1);
      assert.ok(length > stepLength(step) && length <= 30, `${flow.id} ${step.id} ${length.toFixed(1)}`);
    });
  }
});

test("ระหว่างดูภาพยังแสดงผลของขั้นก่อน พอเผยแล้วเห็นทีละจุด จบขั้นเห็นครบ", () => {
  const flow = allFlows[0];
  const position = flow.steps.findIndex((step) => step.gl) + 1;
  assert.equal(readReveal(flow, position, "moving", 0).position, position - 1);
  const first = readReveal(flow, position, "reveal", 1);
  assert.equal(first.position, position);
  assert.ok(first.seen("calc", 0) && first.now("calc", 0));
  assert.ok(!first.seen("line", 0) && !first.seen("history"));
  const done = readReveal(flow, position, "done", Infinity);
  assert.ok(done.seen("line", 0) && done.seen("history") && !done.now("calc", 0));
});

test("อยู่ขั้นสุดท้ายแล้วเลือกแบบอื่น ต้องกลับไปต้นเรื่องของแบบใหม่ได้ทุกคู่", () => {
  for (const before of allFlows) {
    const held = { ...opening(before), position: before.steps.length, run: 3 };
    assert.equal(playFor(held, before), held, "อยู่แบบเดิมต้องเล่นต่อจากขั้นเดิม");
    for (const after of allFlows.filter((flow) => flow !== before)) {
      const { position, phase, beat } = playFor(held, after);
      assert.equal(position, 0, `${before.id} ไป ${after.id}`);
      assert.equal(readReveal(after, position, phase, beat).position, 0);
    }
  }
});
