"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { Flow, Step } from "../flows/types.ts";
import { BUTTONS, stationLine, stepLines, tileLine } from "../lib/narration.ts";
import { readReveal } from "../lib/reveal.ts";
import type { Phase } from "../lib/reveal.ts";
import type { SoundName } from "../lib/sound.ts";
import { CalcSheet } from "./CalcSheet.tsx";
import { useFlowChoice } from "./FlowChoice.tsx";
import type { FixedScene } from "./FlowChoice.tsx";
import { DocChart } from "./DocChart.tsx";
import type { Switched } from "./StepOptions.tsx";
import { DocStates } from "./DocStates.tsx";
import { useChart, ViewSwitch } from "./ViewSwitch.tsx";
import type { DocStatus, FlowDoc } from "../lib/chart.ts";
import { ResultPanel } from "./ResultPanel.tsx";
import type { Choice, Method } from "./ResultPanel.tsx";
import type { ViewControl } from "./scene/CameraRig.tsx";
import type { ScreenSpots } from "./scene/Scene.tsx";
import { SceneBoundary } from "./SceneBoundary.tsx";
import { SceneLabels } from "./SceneLabels.tsx";
import { StepArrows } from "./StepArrows.tsx";
import { StepControls } from "./StepControls.tsx";
import type { LabelMap } from "./SceneLabels.tsx";
import { useDocsTheme } from "./useDocsTheme.ts";
import { useSound } from "./useSound.ts";
import { useSavedSwitch, useSpeaker } from "./useSpeaker.ts";
import { useKeptStep } from "./useKeptStep.ts";
import { useStepPlayer } from "./useStepPlayer.ts";
import { useVoice } from "./useVoice.ts";
import { ValueFlight } from "./ValueFlight.tsx";
import { SplitBar } from "./SplitBar.tsx";

const Scene = dynamic(() => import("./scene/Scene.tsx"), {
  ssr: false,
  loading: () => <p className="scene-message">กำลังเตรียมภาพ</p>,
});

interface TimelineProps {
  flow: Flow;
  position: number;
  /** มีจุด Start หน้าขั้นที่ 1 กดกลับมาอ่านเรื่องย่อได้ */
  start?: boolean;
  onPick: (position: number) => void;
}

export function Timeline({ flow, position, start = false, onPick }: TimelineProps) {
  const list = useRef<HTMLOListElement>(null);
  // จอแคบแถบขั้นตอนยาวกว่าจอ เลื่อนให้เห็นขั้นปัจจุบันเสมอ
  useEffect(() => {
    const bar = list.current;
    const item = bar?.children[Math.max(start ? position : position - 1, 0)] as HTMLElement | undefined;
    if (bar && item) bar.scrollLeft = item.offsetLeft - bar.offsetLeft - (bar.clientWidth - item.offsetWidth) / 2;
  }, [flow, position, start]);
  return (
    <ol className="timeline" ref={list} aria-label="ขั้นตอนทั้งหมด">
      {start && (
        <li className="start" data-state={position === 0 ? "now" : "done"}>
          <button type="button" onClick={() => onPick(0)} title="อ่านเรื่องย่อของกรณีนี้" aria-current={position === 0 ? "step" : undefined}>
            <span>▸</span>Start เรื่องย่อ
          </button>
        </li>
      )}
      {flow.steps.map((step, index) => {
        const number = index + 1;
        const state = number < position ? "done" : number === position ? "now" : "next";
        return (
          <li key={step.id} data-state={state}>
            <button type="button" onClick={() => onPick(number)} aria-current={state === "now" ? "step" : undefined}>
              <span>{state === "done" ? "✓" : number}</span>{step.title}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function Caption({ flow, step, position, story, act }: { flow: Flow; step: Step | undefined; position: number; story?: string; act?: string }) {
  if (!step && story) {
    return (
      <div className="caption" aria-live="polite">
        <h2>เรื่องย่อ</h2>
        <p className="story">{story}</p>
      </div>
    );
  }
  if (!step) {
    return (
      <div className="caption" aria-live="polite">
        <h2>พร้อมเริ่ม{flow.title}</h2>
        <p>กด <b>เดินหน้า</b> ทีละครั้ง ดูเอกสาร สินค้า และเงินเดินทางก่อน แล้วตามตัวเลขที่ลอยไปหาผลลัพธ์</p>
      </div>
    );
  }
  return (
    <div className="caption" aria-live="polite">
      <h2><small>ขั้นที่ {position} จาก {flow.steps.length}</small> {step.title} <a href={step.manual}>{step.menu}</a></h2>
      <p>{act ?? step.what}</p>
      {!act && <p className="why">{step.why}</p>}
    </div>
  );
}

interface SwitchProps { label: string; on: boolean; onChange: (on: boolean) => void; missing?: string }

/** สวิตช์เปิดปิดหนึ่งเรื่อง missing = เหตุผลที่ยังเปิดไม่ได้ */
function Switch({ label, on, onChange, missing }: SwitchProps) {
  return (
    <button type="button" role="switch" className="switch" aria-checked={on && !missing} disabled={Boolean(missing)}
      title={missing} onClick={() => onChange(!on)}>{label}</button>
  );
}

const isNarrow = () => matchMedia("(max-width: 1100px)").matches;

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
  // แผ่นคำนวณยาวกว่าจอได้ เลื่อนเท่าที่ต้องเลื่อนให้เห็นช่องยอดหรือบรรทัดบัญชีที่กำลังเผย
  useEffect(() => {
    if (!guides || !isNarrow()) return;
    board.current?.querySelector('.results [data-now="true"]')?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [guides, beat]);
  return board;
}

/** มาจากปุ่มดูอนิเมชั่นในรายการกรณี แปลว่าอยากดูภาพ จึงเปิดให้แม้เครื่องตั้งลดภาพเคลื่อนไหว */
const prefersStill = () => !new URLSearchParams(location.search).has("play") && matchMedia("(prefers-reduced-motion: reduce)").matches;
const TURN = Math.PI / 5;
const NO_FILES = "ยังไม่มีไฟล์เสียง สร้างได้ด้วยคำสั่ง npm run sounds";

/** เปิดเป็นหน้าของกรณีใช้งานหนึ่งกรณี: ฉากกำหนดไว้แล้ว ใช้หัวข้อ เรื่องย่อ และตัวเลือกของกรณีนั้น */
interface CaseView extends FixedScene { brand: ReactNode; picker: ReactNode; story: string; after: ReactNode; facts: (flow: Flow) => string[]; retell: (flow: Flow) => Flow; method: (flow: Flow) => Method | undefined; choice?: (flow: Flow) => Choice; status?: DocStatus; docs: FlowDoc[]; example: string; now: Switched; links: (position: number) => ReactNode; settings: ReactNode; costs: (flow: Flow, position: number) => ReactNode }

export function FlowPlayer({ sounds, voices, view: caseView }: { sounds: SoundName[]; voices: string[]; view?: CaseView }) {
  const [voiceOn, setVoiceOn] = useSavedSwitch("bc-flow-voice");
  const [soundOn, setSoundOn] = useSavedSwitch("bc-flow-sound");
  const hearing = (voiceOn && voices.length > 0) || (soundOn && sounds.length > 0);
  const { speaker, awake } = useSpeaker(hearing);
  const [speaking, setSpeaking] = useState(false);
  const { say, prepare } = useVoice(voices, voiceOn, speaker, awake, setSpeaking);
  const { flow: chosen, jobs, cases } = useFlowChoice(say, caseView);
  const retell = caseView?.retell;
  const flow = useMemo(() => retell?.(chosen) ?? chosen, [chosen, retell]);
  const [motion, setMotion] = useState(true);
  const [theme, setTheme] = useDocsTheme();
  const [saved, setChart] = useChart();
  const chart = saved && caseView !== undefined;
  const [wide, setWide] = useState(false);
  const player = useStepPlayer({
    flow, motion: motion && !chart, hold: speaking,
    onStep: (step, next) => {
      say(stepLines(step));
      if (next) prepare(stepLines(next));
    },
  });
  const { position, phase, beat, last, auto, show, setAuto } = player;
  useSound(sounds, soundOn && !player.brief, speaker, awake, flow, position, player.run, player.clock);
  const board = useGuidedScroll(phase, position, beat);
  const reveal = useMemo(() => readReveal(flow, position, phase, beat), [flow, position, phase, beat]);
  const spots = useRef<ScreenSpots>({});
  const labels = useRef<LabelMap>(new Map());
  const view = useRef<ViewControl>(null);
  const [ready, setReady] = useState(false);
  const inCase = caseView !== undefined;
  const choice = caseView?.choice?.(chosen);
  const onReady = useCallback(() => setReady(true), []);
  useEffect(() => setMotion(!prefersStill()), []);

  // กดเองให้ภาพขยับสั้นๆ แล้วเห็นผลเลย ส่วนเล่นขั้นนี้และเล่นทุกขั้นเดินเต็มเวลา
  const go = (target: number, animate: boolean, short = true) => {
    setAuto(false);
    show(target, animate, { short });
  };
  const restart = () => {
    say([BUTTONS.restart]);
    go(0, false);
  };
  // เปิดหน้าหรือเปลี่ยนเคส เล่นต่อเนื่องตั้งแต่ต้นทันทีที่ฉากพร้อม
  const kept = useKeptStep(flow, position);
  useEffect(() => {
    show(inCase ? kept() : 0, false, { quiet: true });
    // หน้าของกรณีให้อ่านเรื่องย่อก่อน แล้วค่อยกดเดินหน้า
    setAuto(ready && !inCase && !prefersStill());
  }, [flow, ready, inCase, kept, setAuto, show]);
  const toggleAuto = () => {
    say([auto ? BUTTONS.pause : BUTTONS.play]);
    if (!auto && position === last) show(0, false);
    setAuto(!auto);
  };
  const changeVoice = (on: boolean) => {
    setVoiceOn(on);
    // เปิดกลับมาแล้วเล่าขั้นที่ค้างอยู่ให้เลย ไม่ต้องรอกดปุ่มอื่น
    const step = flow.steps[position - 1];
    if (on && step) say(stepLines(step));
  };
  const changeMotion = (on: boolean) => {
    setMotion(on);
    setAuto(false);
    show(position, false, { quiet: true });
  };
  return (
    <main className={inCase ? "case-view" : undefined}>
      <header>
        {caseView?.brand ?? (
          <div className="brand">
            <p><a href="../index.html">คู่มือทั้งหมด</a> · <a href={flow.guide.href}>{flow.guide.text}</a></p>
            <h1>ดู{flow.title}ทีละขั้น</h1>
          </div>
        )}
        {!inCase && jobs}
        <div className="switches">
          {hearing && !awake && <p className="sound-hint" role="status">แตะหน้าจอหนึ่งครั้งเพื่อเปิดเสียง</p>}
          <Switch label="เสียงบรรยาย" on={voiceOn} onChange={changeVoice} missing={voices.length ? undefined : NO_FILES} />
          <Switch label="เสียงประกอบ" on={soundOn} onChange={setSoundOn} missing={sounds.length ? undefined : NO_FILES} />
          {inCase && <ViewSwitch chart={chart} onChange={(on) => { setAuto(false); show(position, false, { quiet: true }); setChart(on); }} />}
          <Switch label="ภาพเคลื่อนไหว" on={motion} onChange={changeMotion} />
          <Switch label="โหมดมืด" on={theme === "dark"} onChange={(on) => setTheme(on ? "dark" : "light")} />
        </div>
      </header>
      <div className="cases">{caseView?.picker}{cases}</div>
      <div className="board" ref={board} data-chart={chart} data-wide={chart && wide} data-look={phase === "moving" ? "scene" : phase === "reveal" ? "results" : "both"}>
        <section className="stage" aria-label="ภาพขั้นตอนงาน">
          <div className="scene">
            {chart ? <DocChart example={caseView.example} now={caseView.now} docs={caseView.docs} position={position} facts={caseView.facts(flow)} status={caseView.status} onPick={(target) => go(target, false)} wide={wide} onWide={setWide} /> : <SceneBoundary>
              <Scene flow={flow} position={position} clock={player.clock} motion={motion} theme={theme}
                spots={spots} labels={labels} view={view} onReady={onReady} />
              <SceneLabels flow={flow} position={position} labels={labels} onPick={(station) => say([stationLine(station)])} />
            </SceneBoundary>}
            <div className="arrows" data-off={chart}><StepArrows position={position} last={last} onGo={(target) => go(target, false)} /></div>
            {!chart && <div className="view-controls" role="group" aria-label="หมุนภาพ">
              <span>ลากบนภาพเพื่อหมุน</span>
              <button type="button" onClick={() => view.current?.turn(TURN)} aria-label="หมุนซ้าย">↶</button>
              <button type="button" onClick={() => view.current?.home()}>มุมเดิม</button>
              <button type="button" onClick={() => view.current?.turn(-TURN)} aria-label="หมุนขวา">↷</button>
            </div>}
          </div>
          <Timeline flow={flow} position={position} start={inCase} onPick={(target) => go(target, true)} />
          <Caption flow={flow} step={flow.steps[position - 1]} position={position} story={choice?.acts[0] ?? caseView?.story} act={choice?.acts[position]} />
          <StepControls position={position} last={last} motion={motion && !chart} playing={player.playing} paused={player.paused} auto={auto}
            onRestart={restart} onBack={() => (position === 1 ? restart() : go(position - 1, false))} onNext={() => go(position + 1, true)}
            onResult={() => show(position, false, { quiet: true })} onReplay={() => go(position, true, false)}
            onPause={player.setPaused} onAuto={toggleAuto}
            after={caseView?.after} />
        </section>
        {inCase && <SplitBar />}
        {!chart && <CalcSheet step={flow.steps[position - 1]} reveal={reveal} hidden={phase === "moving"} />}
        <ResultPanel flow={flow} reveal={reveal} onPick={(tile) => say([tileLine(tile)])}
          documents={caseView && { position, facts: caseView.facts(flow), story: caseView.story, method: caseView.method(chosen), choice, settings: caseView.settings, links: caseView.links(position), costs: caseView.costs(chosen, position),
            states: <DocStates items={caseView.status?.rows[Math.min(position, caseView.status.rows.length - 1)] ?? []} /> }} />
        <ValueFlight flow={flow} reveal={reveal} spots={spots} />
      </div>
    </main>
  );
}
