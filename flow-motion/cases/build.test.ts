import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { buildFlow as buildOwner, FIRST_VARIANT, JOBS, readSelection } from "../flows/cases.ts";
import { cashStations, findStation } from "../lib/layout.ts";
import { baht, formatBaht } from "../lib/money.ts";
import { goodsBoxes, goodsPose, goodsTrips, paperPose } from "../lib/motion.ts";
import { sideTotal, tileChange, tileValue } from "../lib/results.ts";
import { playLength } from "../lib/reveal.ts";
import { buildFlow, PERPETUAL_ONLY } from "./build.ts";
import { bestLayout, CARD, cornerOf, fitOf, layoutOf, routeOf } from "../lib/chart.ts";
import { costsOf, net, STOCK } from "../lib/costs.ts";
import { caseFacts, ownerFacts, retell } from "./facts.ts";
import { forMode, methodNotes, otherMode, posts } from "./posting.ts";
import { DRIVE } from "./goods.ts";
import type { Mode, UseCase, Value } from "./read.ts";
import { readCaseHash, SYSTEMS } from "./systems.ts";
import type { SystemId } from "./systems.ts";
import { forVat, sceneActs, sceneResults, sceneTypes, split } from "./vat.ts";
import { isStock } from "./tiles.ts";

const MODES: Mode[] = ["perpetual", "periodic"];
const load = (page: string) => JSON.parse(readFileSync(join(import.meta.dirname, "data", `${page}.json`), "utf8")) as UseCase[];
/** ตัวอย่างหนึ่งพร้อมทุกประเภทภาษีที่สลับดูได้ */
const shown = (examples: UseCase["examples"]) => examples.filter(({ scene }) => !scene)
  .flatMap((example) => example.vat?.options.map(({ name, example: item }) => ({ type: ` ${name}`, example: item })) ?? [{ type: "", example }]);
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
  [/ยอดขาย(และภาษีขาย)?จึงเกิดขึ้น/, /ขาย|รายได้|ไม่พบผังบัญชี/, "Cr"],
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
  for (const [id, { page }] of Object.entries(SYSTEMS)) for (const source of load(page)) for (const { example, type } of shown(source.examples)) {
    const flow = buildFlow(id as SystemId, source, example, "perpetual");
    example.steps.forEach((step, index) => {
      const lines = step.lines.perpetual ?? step.lines.periodic;
      if (!lines?.length) return;
      const why = flow.steps[index].why;
      for (const [said, account, side] of CLAIMS) {
        if (said.test(why)) assert.ok(lines.some((line) => account.test(line.account) && (!side || line.side === side)), `${example.id}${type} ขั้น ${index + 1}: ${why}`);
      }
    });
  }
});

for (const [id, { page }] of Object.entries(SYSTEMS)) {
  const system = id as SystemId;
  for (const source of load(page)) for (const { example, type } of shown(source.examples)) for (const mode of MODES) {
    test(`${example.id}${type} ${mode}`, () => {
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
        if (mode === "periodic" && PERPETUAL_ONLY.test(tile.label)) return assert.equal(shown, undefined, `${tile.label} ไม่มีในแบบสิ้นงวด`);
        assert.ok(shown, `ไม่มีช่อง ${tile.label}`);
        const scaled = (text: string) => { const [whole, part = ""] = text.split("."); return BigInt(whole + part.padEnd(shown.places!, "0")); };
        values.forEach((value, at) => {
          const text = (value as { balance: string }).balance;
          assert.equal(tileValue(flow, shown, at), shown.places ? scaled(text) : shown.unit === "บาท" ? satang(text) : BigInt(text), `${tile.label} ขั้น ${at}`);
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

/** บัญชีต้นทุนที่แบบสิ้นงวดห้ามลงระหว่างงวด */
const DAILY_COST = /^(สินค้าคงเหลือ|ต้นทุนขาย|วัตถุดิบคงเหลือ|งานระหว่างทำ)/;
test("ทุกขั้นที่ลงบัญชีเลือกดูได้ทั้งสองวิธี ใบซื้อขายแบบสิ้นงวดไม่ลงสินค้าคงเหลือและต้นทุนขาย", () => {
  for (const [system, { page }] of Object.entries(SYSTEMS)) for (const source of load(page)) for (const example of source.examples) {
    const kinds = example.scene === "cost/average" ? Object.keys(JOBS.cost.kinds).map((kind) => `cost/${kind}`) : [example.scene];
    for (const scene of kinds) {
      const flows = Object.fromEntries(MODES.map((mode) => [mode, scene
        ? forMode(retell(buildOwner(readSelection(`#${scene}`), { ...FIRST_VARIANT, posting: mode })), mode) : buildFlow(system as SystemId, source, example, mode)]));
      const posted = MODES.some((mode) => flows[mode].steps.some((step) => step.gl?.length));
      assert.equal(posts(example), posted, `${example.id} ปุ่มเลือกวิธีไม่ตรงกับการลงบัญชี`);
      for (const mode of MODES) {
        const flow = flows[mode];
        const notes = methodNotes(flow, flows[otherMode(mode)], mode);
        assert.equal(notes.length, flow.steps.length);
        flow.steps.forEach((step, index) => {
          assert.equal(sideTotal(step.gl ?? [], "Dr"), sideTotal(step.gl ?? [], "Cr"), `${flow.id} ${step.title}`);
          const twin = flows[otherMode(mode)].steps.find(({ id }) => id === step.id);
          assert.equal(Boolean(notes[index]), Boolean(step.gl?.length || twin?.gl?.length), `${flow.id} ${step.title}: ${notes[index]}`);
          for (const tile of flow.tiles) tileValue(flow, tile, index + 1);
          for (const line of step.calc ?? []) if (line.tile) assert.ok(flow.tiles.some(({ label }) => label === line.tile), `${flow.id} ${step.title}: ไม่มีช่อง ${line.tile}`);
        });
        if (!scene) continue;
        if (mode === "periodic") {
          const facts = ownerFacts(flow);
          flow.steps.forEach((step, index) => {
            assert.ok(facts[index], `${flow.id} ${step.id} ไม่มีใจความ`);
            if (!/^(close|reverse)/.test(step.id)) assert.ok(!step.gl?.some(({ account }) => DAILY_COST.test(flow.accounts[account].name)), `${flow.id} ${step.title}`);
          });
        }
      }
      if (scene) continue;
      example.steps.forEach((step) => {
        // ใบซื้อหรือขายที่แบบต่อเนื่องลงสินค้าคงเหลือ แบบสิ้นงวดต้องไม่ลงสินค้าคงเหลือหรือต้นทุนขาย
        if (!/^(PU|SI|POS|PIU|PI)\d*-/.test(step.doc)) return;
        const daily = (step.lines.periodic ?? []).filter(({ account }) => DAILY_COST.test(account));
        assert.deepEqual(daily, [], `${example.id} ${step.name}`);
      });
    }
  }
});

test("ประเภทภาษีและทศนิยม: ทุนกับภาษีรวมกันได้เท่ายอดบิล และเศษไม่หายระหว่างสต็อกการ์ดกับบัญชี", () => {
  const find = (page: string, id: string) => load(page).find((source) => source.id === id)!.examples;
  const line = (example: UseCase["examples"][number], step: number, mode: Mode, account: string) =>
    example.steps[step].lines[mode]?.filter((item) => item.account === account).reduce((sum, item) => sum + baht(item.amount), 0n) ?? 0n;
  // พิมพ์ราคาเดียวกัน 107 บาท ต้นทุนต่างกันตามประเภทภาษี
  assert.deepEqual(find("purchase", "pu-31").map((example) => formatBaht(line(example, 1, "perpetual", "สินค้าคงเหลือ"))), ["1,070.00", "1,000.00", "1,070.00", "1,070.00"]);
  assert.deepEqual(find("inventory", "ic-19").map((example) => formatBaht(line(example, 1, "perpetual", "ต้นทุนขาย"))), ["400.00", "373.83", "400.00", "400.00"]);
  for (const [page, id] of [["purchase", "pu-31"], ["sales", "sa-27"], ["inventory", "ic-19"]]) {
    const source = load(page).find((item) => item.id === id)!;
    assert.equal(source.choice, "ประเภทภาษี");
    assert.deepEqual(source.examples.map(({ option }) => option), ["แยกนอก", "รวมใน", "ภาษีศูนย์", "ไม่กระทบภาษี"]);
    assert.equal(new Set(source.examples.map(({ steps, tiles }) => JSON.stringify([steps.map(({ name }) => name), tiles]))).size, 1, `${id} สลับแล้วขั้นไม่ตรงกัน`);
    assert.equal(new Set(source.examples.map(({ acts }) => JSON.stringify(acts))).size, 1, `${id} กล่องกิจกรรมต้องเหมือนกันทุกตัวเลือก`);
    for (const { acts, steps, expect } of source.examples) assert.ok(acts!.length === steps.length + 1 && acts!.every(Boolean) && expect[0]);
  }
  for (const example of [...find("purchase", "pu-31"), ...find("purchase", "pu-32"), ...find("purchase", "pu-33"), ...find("tax", "tx-11")]) {
    const at = example.steps.findIndex(({ lines }) => lines.perpetual);
    assert.equal(line(example, at, "perpetual", "สินค้าคงเหลือ"), line(example, at, "periodic", "ซื้อสินค้า"), example.id);
    assert.equal(line(example, at, "perpetual", "สินค้าคงเหลือ") + line(example, at, "perpetual", "ภาษีซื้อ"), line(example, at, "perpetual", "เจ้าหนี้การค้า") + line(example, at, "perpetual", "ผลต่างจากการปัดเศษ"), example.id);
    assert.equal(line(example, at, "perpetual", "ผลต่างจากการปัดเศษ"), example.id.startsWith("tx-11") ? 1n : 0n, example.id);
  }
  // ต้นทุนขายที่ลงทุกบิล เท่ากับที่ลงครั้งเดียวตอนปิดงวด ยกเว้นเศษที่ตั้งใจแสดง
  for (const example of [...find("inventory", "ic-19"), ...find("inventory", "ic-20")]) {
    const cost = (mode: Mode) => example.steps.reduce((sum, _, step) => sum + line(example, step, mode, "ต้นทุนขาย"), 0n);
    assert.equal(cost("periodic") - cost("perpetual"), example.id === "ic-20-2" ? 1n : 0n, example.id);
    // เศษที่ต่างกันต้องลงบัญชีผลต่างจากการปัดเศษครบ ไม่ค้างในบัญชีสินค้า
    const rounding = example.steps.reduce((sum, _, step) => sum + line(example, step, "perpetual", "ผลต่างจากการปัดเศษ"), 0n);
    assert.equal(cost("perpetual") + rounding, cost("periodic"), example.id);
  }
});

test("ประเภทภาษี: ราคาที่พิมพ์เท่ากัน ยอดก่อนภาษีบวกภาษีเท่ายอดรวม และแบบเดิมของเรื่องไม่เปลี่ยน", () => {
  let count = 0;
  for (const { page } of Object.values(SYSTEMS)) for (const source of load(page)) for (const { id, vat, steps, tiles } of source.examples) {
    if (!vat) continue;
    count += 1;
    assert.equal(vat.acts.length, steps.length + 1, id);
    assert.ok(vat.acts.every((act) => act && !/undefined|\s{2}/.test(act)), `${id}: ${vat.acts}`);
    assert.ok(vat.options.some(({ name }) => name === vat.original) && vat.options.length >= 2, id);
    const typed = vat.options.map(({ example }) => example.steps.map(({ bill }) => bill?.typed ?? "").join());
    assert.equal(new Set(typed).size, 1, `${id} ราคาที่พิมพ์ต้องเท่ากันทุกประเภท`);
    for (const { name, results, example } of vat.options) {
      assert.equal(results.length, steps.length, `${id} ${name}`);
      assert.ok(results.every(Boolean) && example.expect.length > 0, `${id} ${name}`);
      assert.deepEqual(example.tiles, tiles, `${id} ${name} ช่องยอดต้องเหมือนกัน`);
      assert.deepEqual(example.steps.map((step) => step.name), steps.map((step) => step.name));
      if (name === vat.original) assert.deepEqual(example.steps.map(({ lines, values }) => ({ lines, values })), steps.map(({ lines, values }) => ({ lines, values })), id);
      example.steps.forEach((step, index) => {
        const lines = step.lines.perpetual ?? step.lines.periodic ?? [];
        const tax = lines.filter(({ account }) => /^ภาษี(ซื้อ|ขาย)/.test(account));
        if (name === "ภาษีศูนย์" || name === "ไม่กระทบภาษี") assert.equal(tax.length, 0, `${id} ${name} ขั้น ${index + 1} ยังมีภาษี`);
        // ตัวเลขในบรรทัดผลต้องมีจริงในขั้นนั้น
        if (!step.bill) return;
        const known = new Set([0, ...lines.map(({ amount }) => Number(amount)), Number(step.bill.typed), ...lines.flatMap((a) => lines.flatMap((b) => [1, -1].map((sign) => Math.round((Number(a.amount) + sign * Number(b.amount)) * 100) / 100)))]);
        for (const text of results[index].match(/\d[\d,]*(?:\.\d+)?/g) ?? []) assert.ok(known.has(Number(text.replaceAll(",", ""))), `${id} ${name} ขั้น ${index + 1}: ${results[index]}`);
      });
    }
  }
  assert.ok(count >= 90, `${count}`);
});

test("ประเภทภาษีในฉากของเจ้าของ: สมดุลทุกขั้น จบแล้วไม่มียอดค้างที่ไม่ควรมี และทุกขั้นมีกิจกรรมกับผล", () => {
  for (const { page } of Object.values(SYSTEMS)) for (const source of load(page)) for (const { scene, neutral } of source.examples) {
    if (!scene || !sceneTypes(scene).length) continue;
    assert.ok(neutral, scene);
    const flow = retell(buildOwner(readSelection(`#${scene}`), FIRST_VARIANT));
    assert.ok(sceneActs(flow).every(Boolean), `${scene} ${sceneActs(flow)}`);
    // แบบเดิมของเรื่องต้องได้ใจความเดิม และราคาต่อหน่วยที่พิมพ์ต้องไม่เปลี่ยนในทุกแบบ
    const facts = ownerFacts(flow);
    const price = (list: string[]) => list.flatMap((text) => text.match(/ละ [\d,.]+/g) ?? []);
    sceneResults(flow, "แยกนอก", facts).forEach((text, index) => assert.ok(flow.steps[index].gl || text === facts[index], `${scene}: ${text}`));
    for (const type of sceneTypes(scene)) assert.deepEqual(price(sceneResults(flow, type, facts)), price(facts), `${scene} ${type}`);
    for (const type of sceneTypes(scene)) for (const mode of MODES) {
      const made = forMode(forVat(flow, type), mode);
      assert.ok(sceneResults(flow, type, ownerFacts(flow)).every(Boolean), scene);
      made.steps.forEach((step, index) => {
        assert.equal(sideTotal(step.gl ?? [], "Dr"), sideTotal(step.gl ?? [], "Cr"), `${scene} ${type} ${step.title}`);
        for (const tile of made.tiles) {
          const [now, was] = [tileValue(made, tile, index + 1), tileValue(flow, flow.tiles.find(({ label }) => label === tile.label) ?? tile, index + 1)];
          assert.ok(now >= 0n, `${scene} ${type} ${tile.label} ติดลบ`);
          if (mode === "perpetual" && !tile.label.startsWith("ภาษี")) assert.equal(now === 0n, was === 0n, `${scene} ${type} ${tile.label} ขั้น ${index + 1}`);
        }
      });
    }
  }
  assert.deepEqual(split(28500n, "รวมใน"), { base: 26636n, vat: 1864n, total: 28500n });
});

test("ราคารวมภาษี: คิดภาษีก่อน ที่เหลือเป็นยอดก่อนภาษี จึงบวกกลับได้เท่ามูลค่าสุทธิทุกบิล", () => {
  let bills = 0;
  for (const { page } of Object.values(SYSTEMS)) for (const source of load(page)) for (const example of source.examples) {
    for (const { name, example: item } of example.vat?.options ?? []) for (const [index, { bill, lines }] of item.steps.entries()) {
      if (name !== "รวมใน" || !bill) continue;
      bills += 1;
      const all = lines.perpetual ?? lines.periodic!;
      const typed = baht(bill.typed);
      const sum = (test: RegExp) => all.filter(({ account }) => test.test(account)).reduce((total, { amount }) => total + baht(amount), 0n);
      const [tax, off] = [sum(/^ภาษี(ซื้อ|ขาย)/), sum(/^เงินมัดจำ|^เงิน(จ่าย|รับ)ล่วงหน้า$/)];
      const where = `${item.id} ขั้น ${index + 1}`;
      if (!off || /มัดจำ/.test(item.steps[index].name) && !/หัก/.test(item.steps[index].name)) assert.equal(tax, split(typed, "รวมใน").vat, where);
      const base = sum(/^(สินค้าคงเหลือ|ซื้อสินค้า|วัตถุดิบคงเหลือ)$/);
      if (/^ซื้อสินค้า|^รับซื้อ/.test(item.steps[index].name) && base && !off) assert.equal(base + tax, typed, where);
    }
  }
  assert.ok(bills > 180, `${bills}`);
  // หักเงินล่วงหน้าที่ยังไม่มีใบกำกับ: ภาษีคิดจากส่วนที่เหลือ 5,000 ก่อน ที่เหลือทั้งหมดเป็นต้นทุน
  const advance = load("purchase").find(({ id }) => id === "pu-09")!.examples[0].vat!.options.find(({ name }) => name === "รวมใน")!;
  assert.equal(advance.results[1], "ทุน 9,672.90 + ภาษี 327.10 − ล่วงหน้า 5,000 = 5,000 บาท");
});

test("ใบเสนอซื้ออนุมัติได้รอบเดียว: ขอ = อนุมัติ + ยกเลิก และสั่งซื้อ = ทยอยรับครบ", () => {
  const [{ steps, tiles }] = load("purchase").find(({ id }) => id === "pu-02")!.examples;
  const at = (label: string) => steps.map(({ values }) => (values[tiles.findIndex((tile) => tile.label.startsWith(label))] as { balance: string }).balance);
  assert.deepEqual(at("ยังไม่อนุมัติ"), ["10", "4", "0", "0", "0", "0", "0"]);
  assert.deepEqual(at("ค้างรับ"), ["0", "0", "0", "6", "6", "2", "0"]);
  assert.deepEqual(at("สต็อก"), ["0", "0", "0", "0", "0", "4", "6"]);
  assert.equal(steps.filter(({ name }) => name === "อนุมัติใบเสนอซื้อ").length, 1);
});

test("ใบเสนอซื้อใบเดียวออกใบสั่งซื้อได้หลายใบ รวมกันไม่เกินที่ขอ", () => {
  const [{ steps, tiles }] = load("purchase").find(({ id }) => id === "pu-34")!.examples;
  const at = (label: string) => steps.map(({ values }) => (values[tiles.findIndex((tile) => tile.label.startsWith(label))] as { balance: string }).balance);
  assert.deepEqual(at("ใบเสนอซื้อเหลือให้ดึง"), ["10", "4", "0", "0", "0"]);
  assert.deepEqual(at("ค้างรับ"), ["0", "6", "10", "10", "0"]);
  assert.deepEqual(at("สต็อก"), ["0", "0", "0", "0", "10"]);
});

test("ต้นทุนในสต็อกกับบัญชีสินค้าไม่ขัดกัน: ทุกกรณี ทุกประเภทภาษี ยอดสุทธิเท่ากัน", () => {
  let compared = 0;
  for (const [system, { page }] of Object.entries(SYSTEMS)) for (const source of load(page)) for (const { type, example } of shown(source.examples)) {
    const card = buildFlow(system as SystemId, source, example, "perpetual");
    const { rows, places } = costsOf(card, card, [], example.costs);
    const cent = 10n ** BigInt(places - 2);
    let gap = 0n;
    for (const { cost, ledger, opening, why, position, quantity } of rows) {
      const where = `${example.id}${type} ขั้น ${position}`;
      if (cost && !opening) gap += net(cost);
      if (ledger) gap -= net(ledger) * cent;
      if (cost && !cost.in && !cost.out) assert.ok(why, `${where} ทุนเป็นศูนย์แต่ไม่มีเหตุผล`);
      const told = example.costs?.[String(position)];
      if (told && told.side !== "post") {
        assert.equal(BigInt(told.count), quantity.in + quantity.out, `${where} จำนวนไม่ตรงช่องสต็อก`);
        if (told.unit !== "0") assert.ok(JSON.stringify([example.story, example.steps]).replaceAll(",", "").includes(told.unit), `${where} เรื่องไม่ได้บอกทุน ${told.unit}`);
      }
      compared += 1;
    }
    assert.equal(gap, 0n, `${example.id}${type} สต็อกกับบัญชีต่างกัน ${gap}`);
  }
  assert.ok(compared > 500, `${compared}`);
});

test("ฉากของเจ้าของคู่มือ: ต้นทุนในสต็อกเท่ากับบัญชีสินค้าทุกแบบ ทุกประเภทภาษี", () => {
  let compared = 0;
  for (const [job, { kinds }] of Object.entries(JOBS)) for (const kind of Object.keys(kinds)) for (const start of ["quotation", "invoice"] as const) for (const sample of ["single", "multi"] as const) {
    const base = buildOwner(readSelection(`#${job}/${kind}`), { ...FIRST_VARIANT, start, sample });
    for (const type of ["แยกนอก", "รวมใน", "ภาษีศูนย์", "ไม่กระทบภาษี"] as const) {
      const flow = job === "cost" ? base : forVat(base, type);
      const { rows, places } = costsOf(flow, flow);
      const gap = rows.reduce((sum, { cost, ledger }) => sum + (cost ? net(cost) : 0n) - (ledger ? net(ledger) * 10n ** BigInt(places - 2) : 0n), 0n);
      assert.equal(gap, 0n, `${flow.id} ${type} ต่างกัน ${gap}`);
      compared += rows.length;
    }
  }
  assert.ok(compared > 100, `${compared}`);
});

test("ต้นทุนที่จ่ายออกตรงกฎเฉลี่ยเคลื่อนที่: มูลค่าคงเหลือ × จำนวนที่จ่าย ÷ จำนวนคงเหลือ", () => {
  let checked = 0;
  for (const [system, { page }] of Object.entries(SYSTEMS)) for (const source of load(page)) for (const { type, example } of shown(source.examples)) {
    const flow = buildFlow(system as SystemId, source, example, "perpetual");
    const counts = flow.tiles.filter(({ label, unit }) => STOCK.test(label) && !unit.startsWith("บาท"));
    const worths = flow.tiles.filter(({ label }) => /^มูลค่า(?!คูปอง|สุทธิ|เพิ่ม|ค้าง)/.test(label));
    if (counts.length !== worths.length) continue;
    counts.forEach((count, at) => flow.steps.forEach((_, index) => {
      const [out, held, worth] = [-tileChange(flow, count, index + 1), tileValue(flow, count, index), tileValue(flow, worths[at], index)];
      if (out <= 0n) return;
      const want = held <= 0n ? 0n : out === held ? worth : (worth * out * 2n + held) / (held * 2n);
      assert.equal(-tileChange(flow, worths[at], index + 1), want, `${example.id}${type} ขั้น ${index + 1}`);
      checked += 1;
    }));
  }
  assert.ok(checked > 100, `${checked}`);
});

test("สถานะเอกสาร: จำนวนที่เหลือให้รับเท่ากับช่องค้างรับ", () => {
  let checked = 0;
  for (const { page } of Object.values(SYSTEMS)) for (const source of load(page)) for (const example of source.examples) {
    if (example.scene) continue;
    const { status } = example;
    if (!status) continue;
    assert.equal(status.rows.length, example.steps.length + 1, example.id);
    const waiting = example.tiles.findIndex(({ label }) => /^ค้างรับจากใบสั่งซื้อ/.test(label));
    if (waiting < 0 || example.id === "pu-25") continue;
    example.steps.forEach(({ values }, index) => {
      const orders = status.rows[index + 1].filter(({ doc }) => doc.startsWith("PO"));
      const open = orders.some((item) => ["ยังไม่ถูกใช้", "ดึงไปบางส่วน"].includes(item.status));
      assert.equal(open, (values[waiting] as { balance: string }).balance !== "0", `${example.id} ขั้น ${index + 1}`);
      const [part] = orders.filter(({ left }) => left);
      if (part && orders.length === 1) assert.equal(/เหลือ (\d+)/.exec(part.left!)![1], (values[waiting] as { balance: string }).balance, example.id);
      checked += 1;
    });
  }
  assert.ok(checked > 50, `${checked}`);
});

test("Flow เอกสาร: ทุกใบมีกล่องเดียว ต้นทางอยู่ซ้ายเสมอ กล่องและเส้นไม่ทับกันทุกขนาดจอ", () => {
  let boxes = 0;
  for (const { page } of Object.values(SYSTEMS)) for (const source of load(page)) for (const example of source.examples) {
    const docs = example.flow!;
    assert.ok(docs, example.id);
    const { cells } = layoutOf(docs, 99);
    const numbers = docs.filter(({ doc, blocked }) => doc && !blocked).map(({ doc }) => doc);
    assert.equal(new Set(numbers).size, numbers.length, example.id);
    if (!example.scene) example.steps.forEach(({ doc }, index) => {
      if (/^(ตั้งค่า|MS-)/.test(doc)) return;
      assert.equal(docs.filter(({ steps }) => steps.includes(index + 1)).length, 1, `${example.id} ขั้น ${index + 1}`);
    });
    docs.forEach(({ from, name }, child) => {
      for (const { at, step } of from) {
        assert.ok(cells[at].column < cells[child].column, `${example.id} ${name}`);
        assert.ok((docs[at].steps[0] ?? 0) < step, `${example.id} ${name} อ้างใบที่ยังไม่ออก`);
      }
      boxes += 1;
    });
    for (const room of [{ width: 700, height: 440 }, { width: 1150, height: 460 }, { width: 340, height: 270 }]) {
      const made = bestLayout(docs, room);
      const taken = made.cells.map(({ column, row }) => `${column}/${row}`);
      assert.equal(new Set(taken).size, taken.length, `${example.id} กล่องทับกัน`);
      if (docs.length && room.width === 700) assert.ok(fitOf(made.columns, made.rows, room) > 0.42, `${example.id} เล็กเกินไป`);
      docs.forEach(({ from }, child) => from.forEach(({ at }) => {
        const points = routeOf(made.cells, at, child);
        points.slice(1).forEach(([x2, y2], index) => {
          const [x1, y1] = points[index];
          for (const cell of made.cells) {
            const { x, y } = cornerOf(cell);
            const under = Math.max(x1, x2) > x && Math.min(x1, x2) < x + CARD.width && Math.max(y1, y2) > y && Math.min(y1, y2) < y + CARD.height;
            assert.ok(!under, `${example.id} เส้นลอดใต้กล่อง`);
          }
        });
      }));
    }
  }
  assert.ok(boxes > 700, `${boxes}`);
});

test("option: แต่ละขั้นบอกเฉพาะที่ใช้จริง และทุก option กับทุกเมนูมีหน้าให้กดไป", () => {
  const page = readFileSync(join(import.meta.dirname, "..", "..", "flow", "options.html"), "utf8");
  const { options, papers, steps } = JSON.parse(readFileSync(join(import.meta.dirname, "variants", "wiki.json"), "utf8")) as {
    options: Record<string, { name: string; values: { name: string; see?: string }[] }>; papers: Record<string, unknown>; steps: Record<string, Record<string, Record<string, string>>>;
  };
  const examples = new Map(Object.values(SYSTEMS).flatMap(({ page: name }) => load(name)).flatMap((source) => source.examples).map((example) => [example.id, example]));
  for (const id of [...Object.keys(papers), ...Object.keys(options)]) assert.ok(page.includes(`id="${id}"`), id);
  for (const [op, { values }] of Object.entries(options)) for (const { see } of values) assert.ok(!see || examples.has(see), `${op} ${see}`);
  for (const [id, at] of Object.entries(steps)) {
    const example = examples.get(id)!;
    assert.ok(example, id);
    const used = new Set(Object.values(at).flatMap((sets) => Object.keys(sets)));
    assert.deepEqual([...used].sort(), example.settings.filter(({ value }) => value).map(({ id: op }) => op).sort(), id);
    // หน้ารายการบอกชื่อและค่าเดียวกับที่ขั้นใช้
    for (const { id: op, name, value } of example.settings.filter((item) => item.value)) {
      const set = new Set(Object.values(at).flatMap((sets) => sets[op]?.split("|") ?? []));
      const all = options[op].values.map((item) => item.name).filter((item) => set.has(item));
      assert.equal(name, options[op].name, `${id} ${op}`);
      assert.equal(value, all.length > 1 ? `เทียบ ${all.join(" กับ ")}` : all[0], `${id} ${op}`);
      assert.ok(page.includes(`data-ex="${id}"`), `${id} ไม่มีในหน้า option`);
    }
    const last = example.scene ? Math.max(...example.flow!.flatMap((doc) => doc.steps)) : example.steps.length;
    for (const [step, sets] of Object.entries(at)) {
      assert.ok(Number(step) <= last, `${id} ขั้น ${step}`);
      for (const [op, value] of Object.entries(sets)) for (const one of value.split("|")) assert.ok(options[op]?.values.some(({ name }) => name === one), `${id} ${op} ${one}`);
    }
  }
  // ทุกค่าของทุก option มีตัวอย่างอย่างน้อยหนึ่งเรื่อง
  const shown = new Set(Object.values(steps).flatMap((at) => Object.values(at)).flatMap((sets) => Object.entries(sets).flatMap(([op, value]) => value.split("|").map((one) => `${op} ${one}`))));
  for (const [op, { values }] of Object.entries(options)) for (const { name } of values) assert.ok(shown.has(`${op} ${name}`), `${op} ${name} ยังไม่มีตัวอย่าง`);
  for (const [id, { flow }] of examples) for (const { name, steps: at } of flow!) {
    if (/^อนุมัติ/.test(name)) assert.ok(steps[id]?.[at[0]], `${id} ${name} ไม่ได้บอกว่าใช้ option อะไร`);
  }
});
