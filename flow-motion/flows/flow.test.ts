import assert from "node:assert/strict";
import { test } from "node:test";
import { goodsPose, paperPose } from "../lib/motion.ts";
import { sideTotal, tileChange, tileValue } from "../lib/results.ts";
import { allFlows, JOBS, readSelection } from "./cases.ts";
import { readManual } from "./testkit.ts";

const manuals = new Map<string, string>();
const manual = (file: string) => {
  if (!manuals.has(file)) manuals.set(file, readManual(file));
  return manuals.get(file)!;
};
const size = (value: bigint) => (value < 0n ? -value : value);

test("ทุกแบบที่เลือกได้มีขั้นตอนครบและชื่อไม่ซ้ำ", () => {
  assert.equal(allFlows.length, 42);
  assert.equal(new Set(allFlows.map((flow) => flow.id)).size, allFlows.length);
});

test("ลิงก์จากคู่มือเปิดแบบที่ระบุ ค่าที่ไม่รู้จักเปิดแบบแรกของงาน", () => {
  assert.deepEqual(readSelection(""), { job: "purchase", kind: "together" });
  assert.deepEqual(readSelection("#sales"), { job: "sales", kind: "billed" });
  assert.deepEqual(readSelection("#sales/return"), { job: "sales", kind: "return" });
  assert.deepEqual(readSelection("#cost/ไม่มี"), { job: "cost", kind: Object.keys(JOBS.cost.kinds)[0] });
  assert.deepEqual(readSelection("#toString"), { job: "purchase", kind: "together" });
});

for (const flow of allFlows) {
  const last = flow.steps.length;

  test(`${flow.id}: เดบิตเท่ากับเครดิตทุกใบ และทุกบัญชีมีชื่อ`, () => {
    for (const { id, gl = [] } of flow.steps) {
      assert.equal(sideTotal(gl, "Dr"), sideTotal(gl, "Cr"), id);
      for (const line of gl) {
        assert.ok(flow.accounts[line.account]?.name, `${id} ${line.account}`);
        assert.ok(line.amount > 0n, `${id} ${line.account}`);
      }
    }
  });

  test(`${flow.id}: ผลของทุกบรรทัดคำนวณตรงกับช่องยอดที่ชี้ไป`, () => {
    flow.steps.forEach((step, index) => {
      for (const line of step.calc ?? []) {
        if (!line.tile) continue;
        const tile = flow.tiles.find((item) => item.label === line.tile);
        assert.ok(tile, `${step.id} ไม่มีช่อง ${line.tile}`);
        const matches = [size(tileChange(flow, tile, index + 1)), size(tileValue(flow, tile, index + 1))];
        assert.ok(matches.includes(size(line.result)), `${step.id} ${line.label}: ${line.result} ไม่ตรง ${matches}`);
      }
    });
  });

  test(`${flow.id}: ขั้นที่มียอดเปลี่ยนต้องแสดงวิธีคำนวณ`, () => {
    flow.steps.forEach((step, index) => {
      if (flow.tiles.some((tile) => tileChange(flow, tile, index + 1) !== 0n)) assert.ok(step.calc?.length, step.id);
    });
  });

  test(`${flow.id}: ลิงก์คู่มือของทุกขั้นมีจริง`, () => {
    for (const { id, manual: link } of flow.steps) {
      const [file, anchor] = link.replace("../", "").split("#");
      assert.ok(manual(file).includes(`id="${anchor}"`), `${id} ${link}`);
    }
    assert.ok(manual(flow.guide.href.replace("../", "")));
  });

  test(`${flow.id}: เอกสารและกล่องทุกชิ้นอยู่บนฉากตอนจบ และกล่องไม่อยู่ที่เดียวกัน`, () => {
    for (const prop of flow.props.filter((item) => item.kind === "paper")) {
      assert.ok(paperPose(flow, prop, last, Infinity), prop.id);
    }
    const total = flow.goods.reduce((sum, goods) => sum + goods.boxes, 0);
    const spots = Array.from({ length: total }, (_, index) => goodsPose(flow, index, last, Infinity)?.position.join());
    assert.ok(spots.every(Boolean));
    assert.equal(new Set(spots).size, total);
  });

  test(`${flow.id}: เอกสารที่มีรหัส trans_flag อ้างกระดาษที่มีจริง`, () => {
    for (const { id, doc } of flow.steps) {
      if (doc?.prop) assert.ok(flow.props.some((prop) => prop.id === doc.prop), `${id} ${doc.prop}`);
    }
  });
}
