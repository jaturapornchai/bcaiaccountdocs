import assert from "node:assert/strict";
import { test } from "node:test";
import { allFlows } from "../flows/cases.ts";
import type { Flow } from "../flows/types.ts";
import { BOX, cashSpot, cashStations, PAPER, SHELF, TRUCK } from "./layout.ts";
import { coinPose, goodsBoxes, goodsPose, goodsScale, goodsTrips, paperPose, stampPose, stepLength, truckPose, truckStations } from "./motion.ts";
import type { Pose, Trip } from "./motion.ts";
import { GRAVITY, GRIP } from "./physics.ts";
import type { Vec3 } from "./physics.ts";

const FRAME = 1 / 60;

/** เวลาทุกเฟรมของขั้นหนึ่ง */
function* frames(flow: Flow, position: number) {
  const length = stepLength(flow.steps[position - 1]);
  for (let time = 0; time <= length; time += FRAME) yield time;
}
const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** ความลึกที่กล่องสองใบซ้อนกัน ค่าบวกคือทะลุกัน */
const overlap = (a: Pose, b: Pose) => Math.min(
  BOX.width - Math.abs(a.position[0] - b.position[0]),
  BOX.height - Math.abs(a.position[1] - b.position[1]),
  BOX.width - Math.abs(a.position[2] - b.position[2]),
);
const boxPoses = (flow: Flow, position: number, time: number) =>
  goodsBoxes(flow).map((_, index) => goodsPose(flow, index, position, time));

/** กล่องต้องไม่จมพื้น กล่องอื่น ชั้นวาง หรือกระบะรถคันใด */
function assertClear(flow: Flow, position: number, time: number) {
  const boxes = boxPoses(flow, position, time);
  const warehouse = flow.stations.find((station) => station.kind === "warehouse")!;
  const trucks = truckStations(flow).map((station) => truckPose(flow, station.id, position, time));
  const at = `ขั้น ${position} วินาที ${time.toFixed(2)}`;
  boxes.forEach((box, index) => {
    assert.ok(box.position[1] >= BOX.height / 2 - 1e-6, `กล่อง ${index} จมพื้น ${at}`);
    for (let other = index + 1; other < boxes.length; other += 1) {
      const depth = overlap(box, boxes[other]);
      assert.ok(depth < 0.03, `กล่อง ${index} กับ ${other} ทะลุกัน ${depth.toFixed(3)} ${at}`);
    }
    for (const { top, z } of SHELF.rows) {
      const inside = Math.min(
        SHELF.width / 2 + BOX.width / 2 - Math.abs(box.position[0] - warehouse.x),
        SHELF.depth / 2 + BOX.width / 2 - Math.abs(box.position[2] - warehouse.z - z),
        top + BOX.height / 2 - box.position[1],
      );
      assert.ok(inside < 0.03, `กล่อง ${index} ทะลุชั้นวาง ${inside.toFixed(3)} ${at}`);
    }
    for (const truck of trucks) {
      const inBed = Math.min(
        0.725 + BOX.width / 2 - Math.abs(box.position[0] - truck.position[0]),
        1.25 + BOX.width / 2 - Math.abs(box.position[2] - truck.position[2] + 0.25 * truck.facing),
        TRUCK.road + TRUCK.bed + BOX.height / 2 - box.position[1],
      );
      assert.ok(inBed < 0.06, `กล่อง ${index} จมกระบะ ${inBed.toFixed(3)} ${at}`);
    }
  });
}

/** ช่วงที่ลอยอยู่ต้องมีความเร่งลงเท่าแรงโน้มถ่วง */
function assertFalling(height: (time: number) => number | undefined, times: Iterable<number>) {
  let checked = 0;
  for (const time of times) {
    const [a, b, c] = [height(time), height(time + FRAME), height(time + 2 * FRAME)];
    if (a === undefined || b === undefined || c === undefined) continue;
    const pull = -(c - 2 * b + a) / FRAME ** 2;
    assert.ok(Math.abs(pull - GRAVITY) < 0.01, `ความเร่ง ${pull}`);
    checked += 1;
  }
  assert.ok(checked > 20);
}

/** กล่องใบแรกที่หยิบขึ้นรถในเที่ยวนี้ */
const firstPicked = (trip: Trip) => [...trip.routes].find(([, route]) => route.order === 0)![0];

for (const flow of allFlows) {
  const trips = goodsTrips(flow);
  const papers = flow.props.filter((prop) => prop.kind === "paper");
  const paid = flow.steps.findIndex((item) => item.moves.some((move) => move.prop === "cash")) + 1;

  test(`${flow.id}: ของทุกชิ้นเคลื่อนที่ต่อเนื่อง ไม่โผล่ ไม่หาย ไม่กระโดด`, () => {
    for (let position = 1; position <= flow.steps.length; position += 1) {
      let before: (Pose | null)[] | null = null;
      for (const time of [...frames(flow, position), Infinity]) {
        const now = [
          ...boxPoses(flow, position, time),
          ...papers.map((prop) => paperPose(flow, prop, position, time)),
          stampPose(flow, position, time),
        ];
        before?.forEach((pose, index) => {
          const next = now[index];
          assert.ok(!(pose && !next), `ชิ้นที่ ${index} หายไปที่ขั้น ${position} วินาที ${time}`);
          if (pose && next) assert.ok(distance(pose.position, next.position) < 0.6, `ชิ้นที่ ${index} กระโดดที่ขั้น ${position} วินาที ${time}`);
        });
        before = now;
      }
    }
  });

  test(`${flow.id}: จบขั้นหนึ่งแล้วเริ่มขั้นถัดไปจากตำแหน่งเดิม`, () => {
    for (let position = 1; position < flow.steps.length; position += 1) {
      assert.deepEqual(boxPoses(flow, position, Infinity), boxPoses(flow, position + 1, 0));
      for (const { id } of truckStations(flow)) {
        assert.deepEqual(truckPose(flow, id, position, Infinity), truckPose(flow, id, position + 1, 0));
      }
    }
  });

  test(`${flow.id}: กล่องไม่ทะลุกัน ไม่จมพื้น กระบะ หรือชั้นวางในทุกเที่ยว`, () => {
    assert.ok(trips.length > 0);
    for (const trip of trips) {
      for (const time of frames(flow, trip.position)) assertClear(flow, trip.position, time);
      assertClear(flow, trip.position, Infinity);
    }
  });

  test(`${flow.id}: รถออกและจอดนิ่ง ไม่เร่งจนกล่องไถล และล้อหมุนเท่าระยะที่วิ่ง`, () => {
    for (const trip of trips) {
      const at = (time: number) => truckPose(flow, trip.truck.id, trip.position, time);
      let fastest = 0;
      for (const time of frames(flow, trip.position)) {
        const [a, b, c] = [at(time), at(time + FRAME), at(time + 2 * FRAME)].map((pose) => pose.position[2]);
        fastest = Math.max(fastest, Math.abs(c - 2 * b + a) / FRAME ** 2);
      }
      assert.ok(trip.drive > 0, `ขั้น ${trip.position} ไม่เหลือเวลาขับ`);
      assert.ok(fastest > 0 && fastest <= GRIP * GRAVITY, `ขั้น ${trip.position} ความเร่งสูงสุด ${fastest.toFixed(2)} ขับ ${trip.drive.toFixed(2)} วินาที`);
      const travelled = Math.abs(trip.endZ - trip.parkedZ);
      const rolled = Math.abs(at(Infinity).wheel - at(0).wheel) * TRUCK.wheel;
      assert.ok(Math.abs(rolled - travelled) < 1e-9);
    }
  });

  test(`${flow.id}: กล่องที่ลอยอยู่ตกด้วยแรงโน้มถ่วง`, () => {
    for (const trip of trips) {
      const start = trip.start + trip.approach;
      assertFalling(
        (time) => goodsPose(flow, firstPicked(trip), trip.position, start + time).position[1],
        Array.from({ length: 34 }, (_, index) => 0.01 + index * FRAME),
      );
    }
  });

  test(`${flow.id}: เอกสารที่วางอยู่จุดเดียวกันไม่ทับกัน`, () => {
    for (let position = 1; position <= flow.steps.length; position += 1) {
      const rests = papers.flatMap((prop) => paperPose(flow, prop, position, Infinity) ?? []);
      rests.forEach((a, index) => rests.slice(index + 1).forEach((b) => {
        const side = Math.abs(a.position[0] - b.position[0]);
        const depth = Math.abs(a.position[2] - b.position[2]);
        assert.ok(side >= PAPER.width || depth >= 0.05 - 1e-9, `ขั้น ${position} เอกสารทับกัน ${JSON.stringify([a.position, b.position])}`);
      }));
    }
  });

  if (!paid) continue;
  test(`${flow.id}: เงินออกจากกล่องหนึ่งลงอีกกล่องหนึ่ง และตกด้วยแรงโน้มถ่วง`, () => {
    const from = flow.props.find((prop) => prop.kind === "coins")!.origin!;
    const to = flow.steps[paid - 1].moves.find((move) => move.prop === "cash")!.to;
    const stations = cashStations(flow);
    assert.deepEqual(new Set(stations.map((station) => station.id)), new Set([from, to]));
    const path = [...frames(flow, paid)].flatMap((time) => coinPose(flow, 0, 9, paid, time) ?? []);
    const mouth = (id: string) => cashSpot(stations.find((station) => station.id === id)!);
    for (const [pose, spot] of [[path[0], mouth(from)], [path.at(-1)!, mouth(to)]] as const) {
      assert.ok(Math.hypot(pose.position[0] - spot[0], pose.position[2] - spot[2]) < 0.35);
      assert.ok(pose.position[1] < spot[1]);
    }
    assertFalling((time) => coinPose(flow, 0, 9, paid, time)?.position[1], frames(flow, paid));
  });
}

test("งานต้นทุนเริ่มจากคลังว่าง กล่องแบ่งขายมีขึ้นเมื่อถึงขั้นขายของตัวเอง", () => {
  for (const flow of allFlows.filter(({ id }) => id.startsWith("cost-"))) {
    for (const goods of flow.goods.filter(({ origin }) => origin === "warehouse")) {
      const sold = flow.steps.findIndex((step) => step.moves.some((move) => move.prop === goods.id)) + 1;
      assert.ok(sold > 0);
      for (let position = 0; position < sold; position += 1) assert.equal(goodsScale(flow, goods, position, Infinity), 0, flow.id);
      const { start } = flow.steps[sold - 1].moves.find((move) => move.prop === goods.id)!;
      assert.equal(goodsScale(flow, goods, sold, 0), 0);
      assert.equal(goodsScale(flow, goods, sold, start), 1, `${flow.id} ต้องบรรจุเสร็จก่อนยกขึ้นรถ`);
      assert.equal(goodsScale(flow, goods, flow.steps.length, 0), 1);
    }
  }
});
