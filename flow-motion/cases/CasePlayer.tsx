"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { buildFlow } from "./build.ts";
import { caseFacts, ownerFacts, retell } from "./facts.ts";
import type { Example, Mode, UseCase } from "./read.ts";
import { loadCases, SYSTEMS } from "./systems.ts";
import type { SystemId } from "./systems.ts";
import type { Flow } from "../flows/types.ts";
import { readReveal } from "../lib/reveal.ts";
import type { Phase } from "../lib/reveal.ts";
import type { SoundName } from "../lib/sound.ts";
import { CalcSheet } from "../components/CalcSheet.tsx";
import { CasePicker } from "./CasePicker.tsx";
import { FlowPlayer, Timeline } from "../components/FlowPlayer.tsx";
import { ResultPanel } from "../components/ResultPanel.tsx";
import { StepArrows } from "../components/StepArrows.tsx";
import { StepControls } from "../components/StepControls.tsx";
import type { ViewControl } from "../components/scene/CameraRig.tsx";
import type { ScreenSpots } from "../components/scene/Scene.tsx";
import { SceneBoundary } from "../components/SceneBoundary.tsx";
import { SceneLabels } from "../components/SceneLabels.tsx";
import type { LabelMap } from "../components/SceneLabels.tsx";
import { useDocsTheme } from "../components/useDocsTheme.ts";
import { useStepPlayer } from "../components/useStepPlayer.ts";
import { ValueFlight } from "../components/ValueFlight.tsx";
import "./cases.css";

const Scene = dynamic(() => import("../components/scene/Scene.tsx"), {
  ssr: false,
  loading: () => <p className="scene-message">กำลังเตรียมภาพ</p>,
});
const nothing = () => {};
const TURN = Math.PI / 5;
const MOTION_KEY = "bc-case-motion";
const isNarrow = () => matchMedia("(max-width: 1100px)").matches;

function Caption({ flow, example, position }: { flow: Flow; example: Example; position: number }) {
  const step = flow.steps[position - 1];
  if (!step) {
    return (
      <div className="caption" aria-live="polite">
        <h2>เรื่องย่อ</h2>
        <p className="story">{example.story}</p>
      </div>
    );
  }
  return (
    <div className="caption" aria-live="polite">
      <h2><small>ขั้นที่ {position} จาก {flow.steps.length}</small> {step.title} {step.menu && <small>{step.menu}</small>}</h2>
      <p>{step.what}</p>
      <p className="why">{step.why}</p>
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

/** กรณีนี้ลงบัญชีต่างกันระหว่างสองวิธีหรือไม่ */
const differs = (example: Example) => example.steps.some(({ lines }) => JSON.stringify(lines.perpetual) !== JSON.stringify(lines.periodic));

interface PlayerProps { system: SystemId; id: string; example: number; sounds: SoundName[]; voices: string[] }

export function CasePlayer({ system, id, example: number, sounds, voices }: PlayerProps) {
  const [loaded, setLoaded] = useState<{ system: SystemId; cases: UseCase[] } | null>(null);
  const [mode, setMode] = useState<Mode>("perpetual");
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
  const parts = {
    brand: <Brand system={system} source={source} example={example} />,
    after: <Onward cases={cases} source={source} example={example} />,
    picker: <CasePicker system={system} cases={cases} source={source} example={example} mode={differs(example) ? mode : null} onMode={setMode} />,
  };
  // กรณีที่ตรงกับฉากของเจ้าของคู่มือ ใช้ภาพและเสียงของเขาในหน้าแบบเดียวกัน ฉากต้นทุนเลือกดูได้ทั้ง 6 วิธี
  if (example.scene) {
    return <FlowPlayer key={example.id} sounds={sounds} voices={voices}
      view={{ ...parts, scene: example.scene, choose: example.scene === "cost/average", story: example.story, facts: ownerFacts, retell }} />;
  }
  return <Player system={system} source={source} example={example} mode={mode} {...parts} />;
}

const listOf = (system: SystemId) => `../flow/cases-${SYSTEMS[system].page}.html`;

interface CaseProps { system: SystemId; source: UseCase; example: Example }

function Brand({ system, source, example }: CaseProps) {
  const back = `${listOf(system)}#${source.id}`;
  return (
    <div className="brand">
      <p><a className="back" href={back}>‹ รายการกรณี{SYSTEMS[system].name}</a></p>
      <h1>{source.title}</h1>
      {source.examples.length > 1 && example.title && <p className="example">ตัวอย่างที่ {source.examples.indexOf(example) + 1}: {example.title}</p>}
    </div>
  );
}

/** จบขั้นสุดท้ายแล้ว ไปตัวอย่างหรือกรณีถัดไป */
function Onward({ cases, source, example }: { cases: UseCase[]; source: UseCase; example: Example }) {
  const nextExample = source.examples[source.examples.indexOf(example) + 1];
  const next = nextExample ?? cases[cases.indexOf(source) + 1];
  if (!next) return <button type="button" className="primary" disabled>จบระบบนี้แล้ว</button>;
  return <button type="button" className="primary" onClick={() => { location.hash = next.id; }}>{nextExample ? "ตัวอย่างถัดไป ›" : "กรณีถัดไป ›"}</button>;
}

function Player({ system, source, example, mode, brand, picker, after }: CaseProps & { mode: Mode; brand: ReactNode; picker: ReactNode; after: ReactNode }) {
  const flow = useMemo(() => buildFlow(system, source, example, mode), [system, source, example, mode]);
  const facts = useMemo(() => caseFacts(example), [example]);
  const names = useMemo(() => example.steps.map(({ name }) => name), [example]);
  const { motion, stopped, setMotion } = useMotion();
  const [theme, setTheme] = useDocsTheme();
  const { position, phase, beat, last, auto, show, setAuto, clock, paused, setPaused, playing } = useStepPlayer({ flow, motion, hold: false, onStep: nothing });
  const board = useGuidedScroll(phase, position, beat);
  const reveal = useMemo(() => readReveal(flow, position, phase, beat), [flow, position, phase, beat]);
  const spots = useRef<ScreenSpots>({});
  const labels = useRef<LabelMap>(new Map());
  const view = useRef<ViewControl>(null);

  // กดเองให้ภาพขยับสั้นๆ แล้วเห็นผลเลย ส่วนเล่นขั้นนี้และเล่นทุกขั้นเดินเต็มเวลา
  const go = useCallback((target: number, animate: boolean, short = true) => {
    setAuto(false);
    show(target, animate, { short });
  }, [setAuto, show]);
  // เปลี่ยนกรณี กลับไปที่เรื่องย่อก่อนเสมอ ให้อ่านแล้วค่อยกดเดินหน้า
  useEffect(() => go(0, false), [flow, go]);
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
          <Switch label="ภาพเคลื่อนไหว" on={motion} onChange={changeMotion} />
          <Switch label="โหมดมืด" on={theme === "dark"} onChange={(on) => setTheme(on ? "dark" : "light")} />
        </div>
      </header>
      <div className="cases">{picker}</div>
      {stopped && (
        <p className="still" role="status">เครื่องนี้ตั้งค่าลดภาพเคลื่อนไหวไว้ จึงแสดงเป็นภาพนิ่ง
          <button type="button" onClick={() => changeMotion(true)}>เปิดภาพเคลื่อนไหว</button></p>
      )}
      <div className="board" ref={board} data-look={phase === "moving" ? "scene" : phase === "reveal" ? "results" : "both"}>
        <section className="stage" aria-label="ภาพขั้นตอนงาน">
          <div className="scene">
            <SceneBoundary>
              <Scene flow={flow} position={position} clock={clock} motion={motion} theme={theme}
                spots={spots} labels={labels} view={view} onReady={nothing} />
              <SceneLabels flow={flow} position={position} labels={labels} onPick={nothing} />
            </SceneBoundary>
            <StepArrows position={position} last={last} onGo={(target) => go(target, false)} />
            <div className="view-controls" role="group" aria-label="หมุนภาพ">
              <span>ลากบนภาพเพื่อหมุน</span>
              <button type="button" onClick={() => view.current?.turn(TURN)} aria-label="หมุนซ้าย">↶</button>
              <button type="button" onClick={() => view.current?.home()}>มุมเดิม</button>
              <button type="button" onClick={() => view.current?.turn(-TURN)} aria-label="หมุนขวา">↷</button>
            </div>
          </div>
          <Timeline flow={flow} position={position} start onPick={(target) => go(target, true)} />
          <Caption flow={flow} example={example} position={position} />
          <StepControls position={position} last={last} motion={motion} playing={playing} paused={paused} auto={auto}
            onRestart={() => go(0, false)} onBack={() => go(position - 1, false)} onNext={() => go(position + 1, true)}
            onResult={() => show(position, false)} onReplay={() => go(position, true, false)} onPause={setPaused} onAuto={toggleAuto}
            after={after} />
        </section>
        <CalcSheet step={flow.steps[position - 1]} reveal={reveal} hidden={phase === "moving"} />
        <ResultPanel flow={flow} reveal={reveal} onPick={nothing} documents={{ position, facts, names, story: example.story }} />
        <ValueFlight flow={flow} reveal={reveal} spots={spots} />
      </div>
    </main>
  );
}
