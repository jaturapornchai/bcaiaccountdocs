"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { buildFlow as buildOwner, FIRST_VARIANT, readSelection } from "../flows/cases.ts";
import { buildFlow } from "./build.ts";
import { caseFacts, CHECK_FACT, ownerFacts, retell } from "./facts.ts";
import { forVat, GLOSS, sceneActs, sceneResults, sceneTyped, sceneTypes } from "./vat.ts";
import type { VatType } from "./vat.ts";
import type { FlowDoc } from "../lib/chart.ts";
import { DocChart } from "../components/DocChart.tsx";
import { CostTable } from "../components/CostTable.tsx";
import { useChart, ViewSwitch } from "../components/ViewSwitch.tsx";
import { costsOf } from "../lib/costs.ts";
import { DocStates } from "../components/DocStates.tsx";
import { optionValue, UsedOptions, usedAt } from "../components/StepOptions.tsx";
import type { Switched, Used } from "../components/StepOptions.tsx";
import type { CaseStep, Example, Mode, Setting, UseCase, VatOption } from "./read.ts";
import { loadCases, SYSTEMS } from "./systems.ts";
import type { SystemId } from "./systems.ts";
import type { Flow } from "../flows/types.ts";
import { readReveal } from "../lib/reveal.ts";
import type { Phase } from "../lib/reveal.ts";
import type { SoundName } from "../lib/sound.ts";
import { CalcSheet } from "../components/CalcSheet.tsx";
import { CasePicker, ChoiceSwitch, Segment, VatSwitch, ExampleSwitch, namedExamples } from "./CasePicker.tsx";
import { forMode, METHODS, methodNotes, otherMode, posts } from "./posting.ts";
import { FlowPlayer, Timeline } from "../components/FlowPlayer.tsx";
import { ResultPanel } from "../components/ResultPanel.tsx";
import type { Choice } from "../components/ResultPanel.tsx";
import { StepArrows } from "../components/StepArrows.tsx";
import { StepControls } from "../components/StepControls.tsx";
import type { ViewControl } from "../components/scene/CameraRig.tsx";
import type { ScreenSpots } from "../components/scene/Scene.tsx";
import { SceneBoundary } from "../components/SceneBoundary.tsx";
import { SceneLabels } from "../components/SceneLabels.tsx";
import type { LabelMap } from "../components/SceneLabels.tsx";
import { useDocsTheme } from "../components/useDocsTheme.ts";
import { useKeptStep } from "../components/useKeptStep.ts";
import { useStepPlayer } from "../components/useStepPlayer.ts";
import { ValueFlight } from "../components/ValueFlight.tsx";
import "./cases.css";
import { SplitBar } from "../components/SplitBar.tsx";

const Scene = dynamic(() => import("../components/scene/Scene.tsx"), {
  ssr: false,
  loading: () => <p className="scene-message">กำลังเตรียมภาพ</p>,
});
const nothing = () => {};
const TURN = Math.PI / 5;
const MOTION_KEY = "bc-case-motion";
const METHOD_KEY = "bc-case-posting";
const isNarrow = () => matchMedia("(max-width: 1100px)").matches;

const SAME = "ตัวเลขเหมือนกันทุกประเภทภาษี";
/** ก่อนเริ่ม: บอกความหมายของประเภทที่เลือก และเหตุผลถ้ากรณีนี้มีไม่ครบสี่แบบ */
function meaning(type: VatType, names: VatType[]): string {
  const missing = names.length === 4 ? "" : " · เรื่องนี้ต้องมีใบกำกับภาษี จึงมีสองแบบ";
  return `${type}: ${GLOSS[type]}${missing}`;
}

function vatChoice(vat: NonNullable<Example["vat"]>, option: VatOption, switcher: ReactNode): Choice {
  const acts = [...vat.acts, CHECK_FACT];
  return {
    switcher, acts,
    results: [meaning(option.name, vat.options.map(({ name }) => name)), ...option.results.map((result, index) => (result === acts[index + 1] ? SAME : result)), option.example.expect[0]],
  };
}

function sceneChoice(flow: Flow, type: VatType, names: VatType[], story: string, switcher: ReactNode): Choice {
  const acts = sceneActs(flow);
  const results = sceneResults(flow, type, ownerFacts(flow));
  return {
    switcher, acts: [story, ...acts],
    results: [meaning(type, names), ...results.map((result, index) => (index === results.length - 1 ? "ยอดตรงกับบิลและรายการบัญชี" : flow.steps[index].gl ? result : SAME))],
  };
}

/** กล่องกิจกรรมอยู่เหนือปุ่มสลับ ผลของตัวเลือกอยู่ใต้ปุ่ม ขั้นตรวจผลใช้ข้อแรกของสิ่งที่ควรเห็น */
const choiceOf = (source: UseCase, example: Example, facts: string[]): Choice => ({
  switcher: <ChoiceSwitch source={source} example={example} />,
  acts: [...example.acts!, facts.at(-1)!],
  results: [example.title, ...facts.slice(0, -1), example.expect[0]],
  // ส่วนหน้าของรายละเอียดบอกกิจกรรมซ้ำกับกล่อง จึงแสดงเฉพาะที่มาของผลหลังชื่อตัวเลือก
  details: ["", ...example.steps.map(({ detail }) => detail.split(`(${example.option}) `).at(-1)!), ""],
});

/** ราคาที่พิมพ์ในบิล ถ้าขั้นไม่ได้บอกไว้ อ่านจาก "10 ชิ้น @ 107 บาท" */
function typedOf({ bill, detail }: CaseStep): string | undefined {
  if (bill) return bill.typed;
  const found = /([\d,]+) \S+ @ ([\d,]+(?:\.\d+)?) บาท/.exec(detail);
  return found ? (Number(found[1].replaceAll(",", "")) * Number(found[2].replaceAll(",", ""))).toFixed(2) : undefined;
}

/** option ที่ใช้ทั้งเรื่อง แสดงตอนเริ่มและตอนตรวจผล */
function Settings({ example }: { example: Example }) {
  const items = example.settings.filter(({ value }) => value).map(({ id }): Used => ({ op: id, value: optionValue(example.id, id) }));
  if (!items.length) return <p className="used-none">เรื่องนี้ใช้ค่าปกติ ไม่ต้องตั้ง option</p>;
  return <UsedOptions title="option ที่ใช้ในเรื่องนี้" items={items} example={example.id} />;
}

/** option ที่ขั้นนี้กำลังแสดงให้เห็น */
function StepUses({ example, position, now }: { example: Example; position: number; now: Switched }) {
  const kind = example.flow?.find(({ steps }) => steps.includes(position))?.kind;
  return <UsedOptions key={position} title="option ที่ใช้ในขั้นนี้" items={usedAt(example.id, position, now)} example={example.id} kind={kind} />;
}

function Caption({ flow, example, acts, position }: { flow: Flow; example: Example; acts?: string[]; position: number }) {
  const step = flow.steps[position - 1];
  if (!step) {
    return (
      <div className="caption" aria-live="polite">
        <h2>เรื่องย่อ</h2>
        <p className="story">{acts?.[0] ?? example.story}</p>
      </div>
    );
  }
  return (
    <div className="caption" aria-live="polite">
      <h2><small>ขั้นที่ {position} จาก {flow.steps.length}</small> {step.title} {step.menu && <small>{step.menu}</small>}</h2>
      <p>{acts?.[position] ?? step.what}</p>
      {!acts && <p className="why">{step.why}</p>}
    </div>
  );
}

function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return <button type="button" role="switch" className="switch" aria-checked={on} onClick={() => onChange(!on)}>{label}</button>;
}

/** จอแคบที่ฉากกับผลลัพธ์ไม่อยู่ในจอเดียวกัน เลื่อนไปหาส่วนที่กำลังเล่น */
function useGuidedScroll(phase: Phase, position: number, beat: number) {
  const board = useRef<HTMLDivElement>(null);
  const guides = phase !== "done";
  useEffect(() => {
    if (!guides || !isNarrow()) return;
    const find = (name: string) => board.current?.querySelector(name);
    const part = phase === "moving" ? find(".scene") : (find(".calc") ?? find(".summary"));
    part?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [guides, phase, position]);
  useEffect(() => {
    if (!guides || !isNarrow()) return;
    board.current?.querySelector('.results [data-now="true"]')?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [guides, beat]);
  return board;
}

/** ภาพเคลื่อนไหวเปิดหรือปิดตามเครื่อง ถ้าผู้ชมเลือกเองแล้วใช้ตามที่เลือก */
function useMotion(): { motion: boolean; stopped: boolean; setMotion: (on: boolean) => void } {
  const [motion, setMotion] = useState(true);
  const [chosen, setChosen] = useState(true);
  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem(MOTION_KEY); } catch {}
    // มาจากปุ่ม "ดูภาพเคลื่อนไหว" ในรายการกรณี แปลว่าอยากดูภาพ จึงเปิดให้เลย
    if (new URLSearchParams(location.search).has("play")) {
      saved = "on";
      try { localStorage.setItem(MOTION_KEY, saved); } catch {}
    }
    setChosen(saved !== null);
    setMotion(saved === null ? !matchMedia("(prefers-reduced-motion: reduce)").matches : saved === "on");
  }, []);
  return {
    motion, stopped: !motion && !chosen,
    setMotion: (on) => {
      setMotion(on);
      setChosen(true);
      try { localStorage.setItem(MOTION_KEY, on ? "on" : "off"); } catch {}
    },
  };
}

/** วิธีลงบัญชีของกิจการมีแบบเดียว เลือกแล้วจึงใช้กับทุกกรณีและจำไว้ */
function useMode(): [Mode, (mode: Mode) => void] {
  const [mode, setMode] = useState<Mode>("perpetual");
  useEffect(() => { try { if (localStorage.getItem(METHOD_KEY) === "periodic") setMode("periodic"); } catch {} }, []);
  return [mode, (next) => {
    setMode(next);
    try { localStorage.setItem(METHOD_KEY, next); } catch {}
  }];
}

const METHOD_OPTIONS = (Object.keys(METHODS) as Mode[]).map((value) => ({ value, text: METHODS[value] }));

interface PlayerProps { system: SystemId; id: string; example: number; sounds: SoundName[]; voices: string[] }

export function CasePlayer({ system, id, example: number, sounds, voices }: PlayerProps) {
  const [loaded, setLoaded] = useState<{ system: SystemId; cases: UseCase[] } | null>(null);
  const [mode, setMode] = useMode();
  const [picked, setPicked] = useState<{ id: string; type: VatType } | null>(null);
  useEffect(() => {
    let current = true;
    void loadCases(system).then((cases) => { if (current) setLoaded({ system, cases }); });
    return () => { current = false; };
  }, [system]);
  if (loaded?.system !== system) return <main className="case-view"><p className="scene-message" role="status">กำลังเปิดกรณีใช้งาน</p></main>;
  const source = loaded.cases.find((item) => item.id === id);
  if (!source) return <main className="case-view"><p className="scene-message">ไม่พบกรณี {id} <a href={listOf(system)}>ดูรายการกรณี</a></p></main>;
  const { cases } = loaded;
  const example = source.examples[number - 1] ?? source.examples[0];
  const switcher = posts(example) && (
    <Segment label="ลงบัญชีแบบ" value={mode} options={METHOD_OPTIONS} onChange={(value) => setMode(value as Mode)} />
  );
  // ประเภทภาษีเป็นของบิลแต่ละใบ เปลี่ยนกรณีแล้วกลับไปแบบเดิมของเรื่อง
  const pickVat = (type: VatType) => setPicked({ id: example.id, type });
  const chosen = picked?.id === example.id ? picked.type : null;
  const parts = {
    brand: <Brand system={system} source={source} example={example} />,
    after: <Onward cases={cases} source={source} example={example} />,
    picker: <CasePicker system={system} cases={cases} source={source} example={example} />,
  };
  // กรณีที่ตรงกับฉากของเจ้าของคู่มือ ใช้ภาพและเสียงของเขาในหน้าแบบเดียวกัน ฉากต้นทุนเลือกดูได้ทั้ง 6 วิธี
  if (example.scene) {
    const names = sceneTypes(example.scene);
    const type = chosen ?? "แยกนอก";
    const vat = names.length > 0 && {
      choice: (flow: Flow) => sceneChoice(flow, type, names, example.neutral ?? example.story, <VatSwitch names={names} value={type} onChange={pickVat} />),
      facts: (flow: Flow) => sceneResults(flow, type, ownerFacts(flow)),
    };
    return <FlowPlayer key={example.id} sounds={sounds} voices={voices}
      view={{ ...parts, scene: example.scene, choose: example.scene === "cost/average", story: example.story, facts: ownerFacts,
        status: example.status, docs: example.flow ?? NO_DOCS, settings: <Settings example={example} />,
        example: example.id, now: { "op-301": METHOD_VALUE[mode], ...(names.length ? { "op-201": type } : {}) },
        links: (position) => <StepUses example={example} position={position} now={{ "op-301": METHOD_VALUE[mode], ...(names.length ? { "op-201": type } : {}) }} />,
        costs: (flow, position) => <CostTable costs={sceneCosts(flow, type, mode)} position={position} periodic={mode === "periodic"} />,
        posting: mode, retell: retellAs(mode, type), method: (flow) => ({ switcher, notes: ownerNotes(forVat(flow, type), mode) }), ...vat }} />;
  }
  const { vat } = example;
  if (vat) {
    const option = vat.options.find(({ name }) => name === (chosen ?? vat.original))!;
    const names = vat.options.map(({ name }) => name);
    return <Player system={system} source={source} example={option.example} facts={[...option.results, CHECK_FACT]} mode={mode} switcher={switcher} vatType={option.name} {...parts}
      choice={vatChoice(vat, option, <VatSwitch names={names} value={option.name} onChange={pickVat} />)} />;
  }
  const facts = caseFacts(example);
  return <Player system={system} source={source} example={example} facts={facts} mode={mode} switcher={switcher} {...parts}
    choice={source.choice ? choiceOf(source, example, facts) : undefined} />;
}

/** ฟังก์ชันเดิมต่อวิธีลงบัญชีและประเภทภาษี ฉากจึงไม่ถูกสร้างใหม่ทุกครั้งที่จอขยับ */
const made = new Map<string, (flow: Flow) => Flow>();
function retellAs(mode: Mode, type: VatType): (flow: Flow) => Flow {
  const key = `${mode} ${type}`;
  const found = made.get(key) ?? ((flow: Flow) => forMode(forVat(retell(flow), type), mode));
  made.set(key, found);
  return found;
}

const NO_DOCS: FlowDoc[] = [];
/** ชื่อค่าของตัวเลือกวิธีลงบัญชีสินค้าในหน้าตัวเลือก */
const METHOD_VALUE: Record<Mode, string> = { periodic: "สิ้นงวด (Periodic)", perpetual: "ต่อเนื่อง (Perpetual)" };
const sceneCosts = (flow: Flow, type: VatType, mode: Mode) => {
  const card = forVat(flow, type);
  return costsOf(card, forMode(card, mode), flow.steps.map(({ id }) => sceneTyped(flow, id)));
};

/** ฉากของเจ้าของคู่มืออีกวิธีหนึ่ง ฉากต้นทุนสร้างใหม่ด้วยวิธีนั้น ฉากซื้อขายแปลงจากฉากเดิม */
function ownerNotes(flow: Flow, mode: Mode): string[] {
  const [job, kind, sample] = flow.id.split("-");
  const other = job === "cost" ? buildOwner(readSelection(`#cost/${kind}`), { ...FIRST_VARIANT, sample: sample as typeof FIRST_VARIANT.sample, posting: otherMode(mode) }) : flow;
  return methodNotes(forMode(flow, mode), forMode(other, otherMode(mode)), mode);
}

const listOf = (system: SystemId) => `../flow/cases-${SYSTEMS[system].page}.html`;

interface CaseProps { system: SystemId; source: UseCase; example: Example }

function Brand({ system, source, example }: CaseProps) {
  const back = `${listOf(system)}#${source.id}`;
  return (
    <div className="brand">
      <p><a className="back" href={back}>‹ รายการกรณี{SYSTEMS[system].name}</a></p>
      <h1>{source.title}</h1>
      {namedExamples(source) ? <div className="example-switch"><ExampleSwitch source={source} example={example} /></div>
        : source.examples.length > 1 && !source.choice && example.title && <p className="example">ตัวอย่างที่ {source.examples.indexOf(example) + 1}: {example.title}</p>}
    </div>
  );
}

/** จบขั้นสุดท้ายแล้ว ไปตัวอย่างหรือกรณีถัดไป */
function Onward({ cases, source, example }: { cases: UseCase[]; source: UseCase; example: Example }) {
  const nextExample = source.examples[source.examples.indexOf(example) + 1];
  const next = nextExample ?? cases[cases.indexOf(source) + 1];
  if (!next) return <button type="button" className="primary" disabled>จบระบบนี้แล้ว</button>;
  return <button type="button" className="primary" onClick={() => { location.hash = next.id; }}>{nextExample ? (nextExample.option ? `ดูแบบ${nextExample.option} ›` : "ตัวอย่างถัดไป ›") : "กรณีถัดไป ›"}</button>;
}

function Player({ system, source, example, facts, choice: told, mode, switcher, vatType, brand, picker, after }: CaseProps & { facts: string[]; vatType?: VatType; choice?: Choice; mode: Mode; switcher: ReactNode; brand: ReactNode; picker: ReactNode; after: ReactNode }) {
  const flow = useMemo(() => buildFlow(system, source, example, mode), [system, source, example, mode]);
  const method = useMemo(() => (switcher ? { switcher, notes: methodNotes(flow, buildFlow(system, source, example, otherMode(mode)), mode) } : undefined), [system, source, example, mode, flow, switcher]);
  const names = useMemo(() => example.steps.map(({ name }) => name), [example]);
  // ที่มาของผลใช้คำอธิบายของขั้น ถ้ากรณีไม่ได้เขียนไว้เอง
  const choice = told && { ...told, details: told.details ?? ["", ...flow.steps.slice(0, -1).map(({ why }) => why)] };
  const { motion, stopped, setMotion } = useMotion();
  const [chart, setChart] = useChart();
  const [wide, setWide] = useState(false);
  const [theme, setTheme] = useDocsTheme();
  const { position, phase, beat, last, auto, show, setAuto, clock, paused, setPaused, playing } = useStepPlayer({ flow, motion: motion && !chart, hold: false, onStep: nothing });
  const board = useGuidedScroll(phase, position, beat);
  const reveal = useMemo(() => readReveal(flow, position, phase, beat), [flow, position, phase, beat]);
  const costs = useMemo(() => costsOf(mode === "perpetual" ? flow : buildFlow(system, source, example, "perpetual"), flow, example.steps.map(typedOf), example.costs), [system, source, example, mode, flow]);
  const states = example.status?.rows[Math.min(position, example.status.rows.length - 1)] ?? [];
  const now: Switched = { "op-301": METHOD_VALUE[mode], ...(vatType ? { "op-201": vatType } : {}) };
  const dates = useMemo(() => example.steps.map(({ date }) => date), [example]);
  const spots = useRef<ScreenSpots>({});
  const labels = useRef<LabelMap>(new Map());
  const view = useRef<ViewControl>(null);

  // กดเองให้ภาพขยับสั้นๆ แล้วเห็นผลเลย ส่วนเล่นขั้นนี้และเล่นทุกขั้นเดินเต็มเวลา
  const go = useCallback((target: number, animate: boolean, short = true) => {
    setAuto(false);
    show(target, animate, { short });
  }, [setAuto, show]);
  // เปลี่ยนกรณี กลับไปที่เรื่องย่อก่อนเสมอ ให้อ่านแล้วค่อยกดเดินหน้า
  const kept = useKeptStep(flow, position, source.choice ? source.id : example.id);
  useEffect(() => go(kept(), false), [flow, go, kept]);
  const toggleAuto = () => {
    if (!auto && position === last) show(0, false);
    setAuto(!auto);
  };
  const changeMotion = (on: boolean) => {
    setMotion(on);
    setAuto(false);
    show(position, false);
  };
  return (
    <main className="case-view">
      <header>
        {brand}
        <div className="switches">
          <ViewSwitch chart={chart} onChange={(on) => { setAuto(false); show(position, false); setChart(on); }} />
          <Switch label="ภาพเคลื่อนไหว" on={motion} onChange={changeMotion} />
          <Switch label="โหมดมืด" on={theme === "dark"} onChange={(on) => setTheme(on ? "dark" : "light")} />
        </div>
      </header>
      <div className="cases">{picker}</div>
      {stopped && (
        <p className="still" role="status">เครื่องนี้ตั้งค่าลดภาพเคลื่อนไหวไว้ จึงแสดงเป็นภาพนิ่ง
          <button type="button" onClick={() => changeMotion(true)}>เปิดภาพเคลื่อนไหว</button></p>
      )}
      <div className="board" ref={board} data-chart={chart} data-wide={chart && wide} data-look={phase === "moving" ? "scene" : phase === "reveal" ? "results" : "both"}>
        <section className="stage" aria-label="ภาพขั้นตอนงาน">
          <div className="scene">
            {chart ? <DocChart example={example.id} now={now} docs={example.flow ?? NO_DOCS} position={position} dates={dates} facts={facts} status={example.status} onPick={(target) => go(target, false)} wide={wide} onWide={setWide} /> : <SceneBoundary>
              <Scene flow={flow} position={position} clock={clock} motion={motion} theme={theme}
                spots={spots} labels={labels} view={view} onReady={nothing} />
              <SceneLabels flow={flow} position={position} labels={labels} onPick={nothing} />
            </SceneBoundary>}
            <div className="arrows" data-off={chart}><StepArrows position={position} last={last} onGo={(target) => go(target, false)} /></div>
            {!chart && <div className="view-controls" role="group" aria-label="หมุนภาพ">
              <span>ลากบนภาพเพื่อหมุน</span>
              <button type="button" onClick={() => view.current?.turn(TURN)} aria-label="หมุนซ้าย">↶</button>
              <button type="button" onClick={() => view.current?.home()}>มุมเดิม</button>
              <button type="button" onClick={() => view.current?.turn(-TURN)} aria-label="หมุนขวา">↷</button>
            </div>}
          </div>
          <Timeline flow={flow} position={position} start onPick={(target) => go(target, true)} />
          <Caption flow={flow} example={example} acts={choice?.acts} position={position} />
          <StepControls position={position} last={last} motion={motion && !chart} playing={playing} paused={paused} auto={auto}
            onRestart={() => go(0, false)} onBack={() => go(position - 1, false)} onNext={() => go(position + 1, true)}
            onResult={() => show(position, false)} onReplay={() => go(position, true, false)} onPause={setPaused} onAuto={toggleAuto}
            after={after} />
        </section>
        <SplitBar />
        {!chart && <CalcSheet step={flow.steps[position - 1]} reveal={reveal} hidden={phase === "moving"} />}
        <ResultPanel flow={flow} reveal={reveal} onPick={nothing} documents={{ position, facts, names, story: example.story, method, choice, settings: <Settings example={example} />,
          links: <StepUses example={example} position={position} now={now} />, states: <DocStates items={states} />, costs: <CostTable costs={costs} position={position} periodic={mode === "periodic"} /> }} />
        <ValueFlight flow={flow} reveal={reveal} spots={spots} />
      </div>
    </main>
  );
}
