// The owner's scenes as plain data for build_cases.py:  node export_owner.ts <scene> ... > owner_scenes.json   (scenes: owner_cases.py)
const base = new URL("../../", import.meta.url).href;
const { buildFlow, FIRST_VARIANT, JOBS, readSelection } = await import(base + "flows/cases.ts");
const { tileValue } = await import(base + "lib/results.ts");
const { retell } = await import(base + "cases/facts.ts");
const { formatBaht } = await import(base + "lib/money.ts");
const say = (tile: any, value: bigint) => (tile.unit.startsWith("บาท") ? formatBaht(value) : String(value));
const out: any = {};
for (const scene of process.argv.slice(2)) {
  const [job, kind] = scene.split("/");
  const flow: any = retell(buildFlow(readSelection("#" + scene), FIRST_VARIANT));
  const tiles = flow.tiles.map((tile: any) => ({ label: tile.label, unit: tile.unit, values: [0, ...flow.steps.map((_: any, i: number) => i + 1)].map((at) => say(tile, tileValue(flow, tile, at))),
    moves: flow.steps.map((_: any, i: number) => { const d = (tileValue(flow, tile, i + 1) as bigint) - (tileValue(flow, tile, i) as bigint); return d === 0n ? "" : `${d > 0n ? "เพิ่ม" : "ลด"} ${say(tile, d > 0n ? d : -d)}`; }) }));
  out[scene] = { kind: (JOBS as any)[job].kinds[kind], guide: flow.guide.href, tiles,
    steps: flow.steps.map((step: any) => ({ title: step.title, menu: step.menu ?? "", what: step.what, checks: step.checks ?? null, compare: step.compare ?? null,
      gl: (step.gl ?? []).map((line: any) => ({ side: line.side, account: flow.accounts[line.account].name, amount: formatBaht(line.amount) })) })) };
}
console.log(JSON.stringify(out, null, 1));
