import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { buildFlow as buildOwner, FIRST_VARIANT, JOBS, readSelection } from "../flows/cases.ts";
import { cashStations, findStation } from "../lib/layout.ts";
import { baht, formatBaht } from "../lib/money.ts";
import { goodsBoxes, goodsPose, goodsTrips, paperPose } from "../lib/motion.ts";
import { sideTotal, tileValue } from "../lib/results.ts";
import { playLength } from "../lib/reveal.ts";
import { buildFlow } from "./build.ts";
import { caseFacts, ownerFacts } from "./facts.ts";
import { DRIVE } from "./goods.ts";
import type { Mode, UseCase, Value } from "./read.ts";
import { readCaseHash, SYSTEMS } from "./systems.ts";
import type { SystemId } from "./systems.ts";
import { isStock } from "./tiles.ts";

const MODES: Mode[] = ["perpetual", "periodic"];
const load = (page: string) => JSON.parse(readFileSync(join(import.meta.dirname, "data", `${page}.json`), "utf8")) as UseCase[];
const satang = (text: string) => (/\./.test(text) ? baht(text.replace(/\.(\d)$/, ".$10")) : BigInt(text) * 100n);

test("ทุกรหัสกรณีเปิดได้จากท้าย URL และรหัสของงานเดิมไม่ถูกแย่ง", () => {
  for (const [system, { page }] of Object.entries(SYSTEMS)) {
    for (const source of load(page)) assert.deepEqual(readCaseHash(`#${source.id}`), { system, id: source.id, example: 1 });
  }
  for (const hash of ["", "#purchase", "#sales/return", "#cost/fifo"]) assert.equal(readCaseHash(hash), null);
});

test("กรณีที่ใช้ฉากของเจ้าของคู่มือ ชี้ไปฉากที่มีจริง ไม่ซ้ำกัน และมีเรื่องย่อ", () => {
  const scenes = Object.values(SYSTEMS).flatMap(({ page }) => load(page)).flatMap((source) => source.examples).filter((example) => example.scene);
  assert.ok(scenes.length > 0);
  assert.equal(new Set(scenes.map(({ scene }) => scene)).size, scenes.length);
  for (const { id, scene, story } of scenes) {
    const [job, kind] = scene!.split("/");
    assert.ok(Object.hasOwn(JOBS[job as keyof typeof JOBS].kinds, kind), `${id}: ${scene}`);
    assert.ok(story, id);
  }
});

/** สิ่งที่คำอธิบายบอก ต้องมีอยู่จริงในคู่บัญชีของขั้นเดียวกัน */
const CLAIMS: [said: RegExp, account: RegExp, side?: "Dr" | "Cr"][] = [
  [/ยอดขาย(และภาษีขาย)?จึงเกิดขึ้น/, /ขาย|รายได้/, "Cr"],
  [/ภาษีขายจึง(เกิดขึ้น|เพิ่ม)/, /^ภาษีขาย(?!.*ไม่ถึงกำหนด)/, "Cr"],
  [/ภาษีขายพักไว้/, /^ภาษีขายยังไม่ถึงกำหนด/, "Cr"],
  [/ภาษีขายลดลง/, /^ภาษีขาย/, "Dr"],
  [/ภาษีซื้อจึงลด/, /^ภาษีซื้อ/, "Cr"],
  [/ภาษีซื้อจึงเพิ่ม/, /^ภาษีซื้อ/, "Dr"],
  [/เริ่มเป็นหนี้ผู้ขาย/, /เจ้าหนี้/, "Cr"],
  [/ลูกหนี้(จึง)?ลดลง/, /ลูกหนี้/, "Cr"],
  [/หนี้(ที่ค้าง|ผู้ขาย)จึงลดลง/, /เจ้าหนี้/, "Dr"],
  [/เงินเข้ามา|เงินจึงเข้า/, /เงินสด|เงินฝาก|ธนาคาร/, "Dr"],
  [/เงินออกจากกิจการ|เงินจึงออก/, /เงินสด|เงินฝาก|ธนาคาร/, "Cr"],
  [/รับล่วงหน้า ยัง|จ่ายล่วงหน้า ยัง/, /ล่วงหน้า/],
];
test("คำอธิบายไม่ขัดกับคู่บัญชีของขั้นเดียวกัน", () => {
  for (const [id, { page }] of Object.entries(SYSTEMS)) for (const source of load(page)) for (const example of source.examples.filter(({ scene }) => !scene)) {
    const flow = buildFlow(id as SystemId, source, example, "perpetual");
    example.steps.forEach((step, index) => {
      const lines = step.lines.perpetual ?? step.lines.periodic;
      if (!lines?.length) return;
      const why = flow.steps[index].why;
      for (const [said, account, side] of CLAIMS) {
        if (said.test(why)) assert.ok(lines.some((line) => account.test(line.account) && (!side || line.side === side)), `${example.id} ขั้น ${index + 1}: ${why}`);
      }
    });
  }
});

for (const [id, { page }] of Object.entries(SYSTEMS)) {
  const system = id as SystemId;
  for (const source of load(page)) for (const example of source.examples.filter(({ scene }) => !scene)) for (const mode of MODES) {
    test(`${example.id} ${mode}`, () => {
      const flow = buildFlow(system, source, example, mode);
      assert.equal(flow.steps.length, example.steps.length + 1);
      const story = flow.steps.map((step) => step.what).join("\n");

      // ยอดทุกช่องทุกขั้นตรงกับหน้าคู่มือ ช่องที่คู่มือไม่ได้ให้ตัวเลขต้องเล่าเป็นข้อความ
      example.tiles.forEach((tile, column) => {
        const values: Value[] = [example.opening[column], ...example.steps.map((step) => step.values[column])];
        const shown = flow.tiles.find((item) => "quantity" in item.source && item.source.quantity === `t${column}`);
        if (values.some((value) => "said" in value)) {
          assert.equal(shown, undefined, `${tile.label} ไม่มีตัวเลขครบ แต่แสดงเป็นช่องยอด`);
          values.slice(1).forEach((value, at) => {
            const same = JSON.stringify(value) === JSON.stringify(values[at]) && !("said" in value && value.said === "ยังไม่ระบุ");
            if ("said" in value && value.said !== "–" && !same) assert.ok(story.includes(`${tile.label}: ${value.said}`), `${tile.label}: ${value.said}`);
          });
          return;
        }
        assert.ok(shown, `ไม่มีช่อง ${tile.label}`);
        values.forEach((value, at) => {
          const text = (value as { balance: string }).balance;
          assert.equal(tileValue(flow, shown, at), shown.unit === "บาท" ? satang(text) : BigInt(text), `${tile.label} ขั้น ${at}`);
        });
      });
      assert.equal(new Set(flow.tiles.map((tile) => tile.label)).size, flow.tiles.length, "ชื่อช่องยอดซ้ำ");
      assert.equal(new Set(flow.tiles.map((tile) => tile.column)).size, flow.tiles.length, "หัวคอลัมน์ซ้ำ");

      flow.steps.forEach((step, index) => {
        const from = example.steps[index];
        // คู่บัญชีตรงกับคู่มือทุกบรรทัดและสมดุล
        assert.deepEqual((step.gl ?? []).map((line) => [flow.accounts[line.account].name, line.side, formatBaht(line.amount).replaceAll(",", "")]),
          (from?.lines[mode] ?? []).map((line) => [line.account, line.side, line.amount]));
        assert.equal(sideTotal(step.gl ?? [], "Dr"), sideTotal(step.gl ?? [], "Cr"), step.title);
        if (from?.unposted) assert.ok(step.why.includes("คู่มือยังไม่ระบุการลงบัญชี"));
        const keys = (step.gl ?? []).map((line) => line.account + line.side);
        assert.equal(new Set(keys).size, keys.length);
        assert.equal(new Set((step.calc ?? []).map((line) => line.label)).size, step.calc?.length ?? 0, "วิธีคำนวณซ้ำบรรทัด");
        assert.ok(step.why && step.title && step.title.length <= 48, `${step.title} | ${step.why}`);
        const length = playLength(flow, index + 1);
        assert.ok(length > 0 && length < 40, `${step.title} ยาว ${length.toFixed(1)} วินาที`);
        for (const move of step.moves) {
          if (move.to !== "screen") findStation(flow, move.to);
          assert.ok(move.start >= 0 && move.duration > 0);
        }
        for (const stop of step.focus) findStation(flow, stop);
      });
      for (const tile of flow.tiles) findStation(flow, tile.from);
      assert.equal(new Set(flow.steps.map((step) => step.title)).size, flow.steps.length, "ชื่อขั้นซ้ำ");

      // ฉาก: ของและเอกสารไปถึงที่หมาย ไม่ทับกัน และของในคลังเท่ากับช่องยอด
      for (const trip of goodsTrips(flow)) assert.ok(Math.abs(trip.drive - DRIVE) < 1e-9);
      const boxes = goodsBoxes(flow);
      const held = example.tiles.flatMap((tile, column) => (isStock(tile.label) ? [flow.tiles.find((item) => "quantity" in item.source && item.source.quantity === `t${column}`)!] : []));
      const real = example.tiles.findIndex((tile) => tile.label.startsWith("ของจริง"));
      const counted = real < 0 ? held : held.filter((tile) => "quantity" in tile.source && tile.source.quantity === `t${real}`);
      for (let at = 0; at <= flow.steps.length; at += 1) {
        const spots = boxes.map((_, box) => goodsPose(flow, box, Math.max(at, 1), at ? Infinity : -1).position.map((n) => n.toFixed(2)).join());
        assert.equal(new Set(spots).size, boxes.length, `กล่องซ้อนกัน ขั้น ${at}`);
        const papers = flow.props.filter((prop) => prop.kind === "paper")
          .map((prop) => paperPose(flow, prop, at, Infinity)?.position.map((n) => n.toFixed(3)).join()).filter(Boolean);
        assert.equal(new Set(papers).size, papers.length, `เอกสารทับกัน ขั้น ${at}`);
        const inside = flow.goods.filter((lot) => (flow.steps.slice(0, at).flatMap((step) => step.moves)
          .findLast((move) => move.prop === lot.id)?.to ?? lot.origin) === "warehouse").reduce((sum, lot) => sum + parseInt(lot.tag![1], 10), 0);
        const expected = counted.reduce((sum, tile) => sum + Math.max(0, Number(tileValue(flow, tile, at))), 0);
        assert.equal(inside, expected, `ของในคลังไม่ตรงกับช่องยอด ขั้น ${at}`);
      }
      const coins = flow.props.filter((prop) => prop.kind === "coins");
      if (coins.length) assert.ok(cashStations(flow).length >= 2);
    });
  }
}

test("ทุกขั้นมีใจความสั้นให้อ่านที่ฝั่งผลลัพธ์ และฉากของเจ้าของไม่มีตัวเลขที่เรื่องไม่ได้บอก", () => {
  const figures = (text: string) => (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((item) => Number(item.replaceAll(",", "")));
  for (const [system, { page }] of Object.entries(SYSTEMS)) {
    for (const source of load(page)) {
      for (const example of source.examples) {
        const flows = !example.scene ? [buildFlow(system as SystemId, source, example, "perpetual")]
          : (example.scene === "cost/average" ? Object.keys(JOBS.cost.kinds).map((kind) => `cost/${kind}`) : [example.scene])
            .map((scene) => buildOwner(readSelection(`#${scene}`), FIRST_VARIANT));
        for (const flow of flows) {
          const facts = example.scene ? ownerFacts(flow) : caseFacts(example);
          assert.equal(facts.length, flow.steps.length, flow.id);
          facts.forEach((fact, index) => assert.ok(fact, `${example.id} ${flow.id} ขั้น ${index + 1} ไม่มีใจความ`));
          if (!example.scene) continue;
          const known = new Set([6, ...figures(example.story), ...flow.steps.flatMap((step, index) => [
            ...figures(step.what), ...(step.gl ?? []).map(({ amount }) => Number(amount) / 100),
            ...flow.tiles.map((tile) => Number(tileValue(flow, tile, index + 1)) / (tile.unit.startsWith("บาท") ? 100 : 1))])]);
          facts.forEach((fact, index) => figures(fact.replace(/L\d/g, "")).forEach((value) => assert.ok(known.has(value), `${flow.id} ขั้น ${index + 1}: ${value}`)));
        }
      }
    }
  }
});
