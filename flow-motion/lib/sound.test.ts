import assert from "node:assert/strict";
import { test } from "node:test";
import { allFlows } from "../flows/cases.ts";
import type { Flow } from "../flows/types.ts";
import { COIN } from "./layout.ts";
import { coinPose, goodsBoxes, goodsPose, happenings, paperPose, sinceStamp, truckPose, truckStations } from "./motion.ts";
import { playLength } from "./reveal.ts";
import { measure, soundCues, SOUNDS } from "./sound.ts";

const steps = allFlows.flatMap((flow) => flow.steps.map((step, index) => ({ flow, step, position: index + 1 })));
const times = (flow: Flow, position: number, kind: string) =>
  happenings(flow, position).filter((item) => item.kind === kind).map((item) => item.at);
const NEAR = 0.002;

test("เสียงกล่องดังตอนกล่องแตะที่พอดี และครบทุกใบทั้งขึ้นและลง", () => {
  for (const { flow, step, position } of steps) {
    const boxes = goodsBoxes(flow).map((_, index) => index);
    const height = (index: number, time: number) => goodsPose(flow, index, position, time).position[1];
    const sounds = times(flow, position, "box");
    for (const at of sounds) {
      const landed = boxes.some((index) =>
        height(index, at - 0.03) > height(index, at) + 0.01 && height(index, at + NEAR) >= height(index, at) - 1e-3);
      assert.ok(landed, `${flow.id} ${step.id} ${at.toFixed(2)}`);
    }
    const moved = boxes.filter((index) => {
      const place = (time: number) => goodsPose(flow, index, position, time).position.map((value) => value.toFixed(3)).join();
      return place(0) !== place(Infinity);
    });
    assert.equal(sounds.length, moved.length * 2, `${flow.id} ${step.id}`);
  }
});

test("เสียงรถดังเฉพาะตอนรถวิ่ง", () => {
  for (const { flow, step, position } of steps) {
    const z = (time: number) => truckStations(flow).map((truck) => truckPose(flow, truck.id, position, time).position[2]);
    const travelled = (a: number, b: number) => z(b).reduce((sum, value, index) => sum + Math.abs(value - z(a)[index]), 0);
    let heard = 0;
    for (const { at, length } of happenings(flow, position).filter((item) => item.kind === "drive")) {
      assert.ok(length! > 1 && length! <= SOUNDS.drive.seconds - 1, `${flow.id} ${step.id} ไฟล์เสียงรถสั้นกว่าที่วิ่ง`);
      heard += travelled(at, at + length!);
    }
    const whole = Array.from({ length: 400 }, (_, index) => travelled(index / 10, (index + 1) / 10)).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(heard - whole) < 0.01, `${flow.id} ${step.id} ${heard} ${whole}`);
  }
});

test("เสียงเอกสาร ตราประทับ และเหรียญตรงกับภาพ", () => {
  for (const { flow, step, position } of steps) {
    const name = `${flow.id} ${step.id}`;
    const papers = flow.props.filter((prop) => prop.kind === "paper");
    for (const at of times(flow, position, "print")) {
      assert.ok(papers.some((prop) => !paperPose(flow, prop, position, at - NEAR) && paperPose(flow, prop, position, at + NEAR)), name);
    }
    for (const at of times(flow, position, "stamp")) {
      assert.ok(papers.some((prop) => Math.abs(sinceStamp(flow, prop.id, position, at)) < NEAR), name);
    }
    const coins = times(flow, position, "coin");
    assert.ok(coins.length === 0 || coins.length === COIN.count, name);
    coins.forEach((at, index) => {
      assert.ok(coinPose(flow, index, COIN.count, position, at - NEAR) && !coinPose(flow, index, COIN.count, position, at + NEAR), name);
    });
  }
});

test("ทุกขั้นมีเสียง และทุกเสียงเริ่มก่อนจบขั้น", () => {
  for (const { flow, step, position } of steps) {
    const cues = soundCues(flow, position);
    assert.ok(cues.length > 0, `${flow.id} ${step.id}`);
    assert.ok(cues.every((cue) => cue.at >= 0 && cue.at < playLength(flow, position)), `${flow.id} ${step.id}`);
  }
});

test("ความยาวและคำสั่งของทุกเสียงอยู่ในช่วงที่ ElevenLabs รับ", () => {
  for (const [name, { prompt, seconds, level }] of Object.entries(SOUNDS)) {
    assert.ok(seconds >= 0.5 && seconds <= 30 && prompt.length > 20 && level > 0 && level <= 1, name);
  }
});

test("ตัดช่วงเงียบต้นไฟล์และปรับความดังให้เท่ากัน", () => {
  const samples = new Float32Array(1000);
  samples.fill(0.5, 500, 600);
  assert.deepEqual(measure(samples, 1000), { offset: 0.49, gain: 2 });
  assert.deepEqual(measure(new Float32Array(10), 1000), { offset: 0, gain: 0 });
});
