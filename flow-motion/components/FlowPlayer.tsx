"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Flow, Step } from "../flows/types.ts";
import { BUTTONS, stationLine, stepLines, tileLine } from "../lib/narration.ts";
import { readReveal } from "../lib/reveal.ts";
import type { Phase } from "../lib/reveal.ts";
import type { SoundName } from "../lib/sound.ts";
import { CalcSheet } from "./CalcSheet.tsx";
import { useFlowChoice } from "./FlowChoice.tsx";
import { ResultPanel } from "./ResultPanel.tsx";
import type { ViewControl } from "./scene/CameraRig.tsx";
import type { ScreenSpots } from "./scene/Scene.tsx";
import { SceneBoundary } from "./SceneBoundary.tsx";
import { SceneLabels } from "./SceneLabels.tsx";
import type { LabelMap } from "./SceneLabels.tsx";
import { useDocsTheme } from "./useDocsTheme.ts";
import { useSound } from "./useSound.ts";
import { useSavedSwitch, useSpeaker } from "./useSpeaker.ts";
import { useStepPlayer } from "./useStepPlayer.ts";
import { useVoice } from "./useVoice.ts";
import { ValueFlight } from "./ValueFlight.tsx";

const Scene = dynamic(() => import("./scene/Scene.tsx"), {
  ssr: false,
  loading: () => <p className="scene-message">กำลังเตรียมภาพ</p>,
});

function Timeline({ flow, position, onPick }: { flow: Flow; position: number; onPick: (position: number) => void }) {
  const list = useRef<HTMLOListElement>(null);
  // จอแคบแถบขั้นตอนยาวกว่าจอ เลื่อนให้เห็นขั้นปัจจุบันเสมอ
  useEffect(() => {
    const bar = list.current;
    const item = bar?.children[Math.max(position - 1, 0)] as HTMLElement | undefined;
    if (bar && item) bar.scrollLeft = item.offsetLeft - bar.offsetLeft - (bar.clientWidth - item.offsetWidth) / 2;
  }, [flow, position]);
  return (
    <ol className="timeline" ref={list} aria-label="ขั้นตอนทั้งหมด">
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

function Caption({ flow, step, position }: { flow: Flow; step: Step | undefined; position: number }) {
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
      <p>{step.what}</p>
      <p className="why">{step.why}</p>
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

const prefersStill = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const TURN = Math.PI / 5;
const NO_FILES = "ยังไม่มีไฟล์เสียง สร้างได้ด้วยคำสั่ง npm run sounds";

export function FlowPlayer({ sounds, voices }: { sounds: SoundName[]; voices: string[] }) {
  const [voiceOn, setVoiceOn] = useSavedSwitch("bc-flow-voice");
  const [soundOn, setSoundOn] = useSavedSwitch("bc-flow-sound");
  const hearing = (voiceOn && voices.length > 0) || (soundOn && sounds.length > 0);
  const { speaker, awake } = useSpeaker(hearing);
  const [speaking, setSpeaking] = useState(false);
  const { say, prepare } = useVoice(voices, voiceOn, speaker, awake, setSpeaking);
  const { flow, jobs, cases } = useFlowChoice(say);
  const [motion, setMotion] = useState(true);
  const [theme, setTheme] = useDocsTheme();
  const player = useStepPlayer({
    flow, motion, hold: speaking,
    onStep: (step, next) => {
      say(stepLines(step));
      if (next) prepare(stepLines(next));
    },
  });
  const { position, phase, beat, last, auto, show, setAuto } = player;
  useSound(sounds, soundOn, speaker, awake, flow, position, player.run, player.clock);
  const board = useGuidedScroll(phase, position, beat);
  const reveal = useMemo(() => readReveal(flow, position, phase, beat), [flow, position, phase, beat]);
  const spots = useRef<ScreenSpots>({});
  const labels = useRef<LabelMap>(new Map());
  const view = useRef<ViewControl>(null);
  const [ready, setReady] = useState(false);
  const onReady = useCallback(() => setReady(true), []);
  useEffect(() => setMotion(!prefersStill()), []);

  const go = (target: number, animate: boolean) => {
    setAuto(false);
    show(target, animate);
  };
  const restart = () => {
    say([BUTTONS.restart]);
    go(0, false);
  };
  // เปิดหน้าหรือเปลี่ยนเคส เล่นต่อเนื่องตั้งแต่ต้นทันทีที่ฉากพร้อม
  useEffect(() => {
    show(0, false);
    setAuto(ready && !prefersStill());
  }, [flow, ready, setAuto, show]);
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
    show(position, false, true);
  };
  return (
    <main>
      <header>
        <div className="brand">
          <p><a href="../index.html">คู่มือทั้งหมด</a> · <a href={flow.guide.href}>{flow.guide.text}</a></p>
          <h1>ดู{flow.title}ทีละขั้น</h1>
        </div>
        {jobs}
        <div className="switches">
          {hearing && !awake && <p className="sound-hint" role="status">แตะหน้าจอหนึ่งครั้งเพื่อเปิดเสียง</p>}
          <Switch label="เสียงบรรยาย" on={voiceOn} onChange={changeVoice} missing={voices.length ? undefined : NO_FILES} />
          <Switch label="เสียงประกอบ" on={soundOn} onChange={setSoundOn} missing={sounds.length ? undefined : NO_FILES} />
          <Switch label="ภาพเคลื่อนไหว" on={motion} onChange={changeMotion} />
          <Switch label="โหมดมืด" on={theme === "dark"} onChange={(on) => setTheme(on ? "dark" : "light")} />
        </div>
      </header>
      <div className="cases">{cases}</div>
      <div className="board" ref={board} data-look={phase === "moving" ? "scene" : phase === "reveal" ? "results" : "both"}>
        <section className="stage" aria-label="ภาพขั้นตอนงาน">
          <div className="scene">
            <SceneBoundary>
              <Scene flow={flow} position={position} clock={player.clock} motion={motion} theme={theme}
                spots={spots} labels={labels} view={view} onReady={onReady} />
              <SceneLabels flow={flow} position={position} labels={labels} onPick={(station) => say([stationLine(station)])} />
            </SceneBoundary>
            <div className="view-controls" role="group" aria-label="หมุนภาพ">
              <span>ลากบนภาพเพื่อหมุน</span>
              <button type="button" onClick={() => view.current?.turn(TURN)} aria-label="หมุนซ้าย">↶</button>
              <button type="button" onClick={() => view.current?.home()}>มุมเดิม</button>
              <button type="button" onClick={() => view.current?.turn(-TURN)} aria-label="หมุนขวา">↷</button>
            </div>
          </div>
          <Timeline flow={flow} position={position} onPick={(target) => go(target, true)} />
          <Caption flow={flow} step={flow.steps[position - 1]} position={position} />
          <div className="controls">
            <button type="button" onClick={restart} disabled={position === 0}>เริ่มใหม่</button>
            <button type="button" onClick={() => (position === 1 ? restart() : go(position - 1, false))} disabled={position === 0}>ย้อนกลับ</button>
            <button type="button" className="primary" onClick={() => go(position + 1, true)} disabled={position === last}>
              เดินหน้า
            </button>
            <button type="button" onClick={() => go(position, true)} disabled={position === 0 || !motion}>ดูขั้นนี้ซ้ำ</button>
            <button type="button" aria-pressed={auto} onClick={toggleAuto}>
              {auto ? "หยุดเล่น" : position === last ? "เล่นอีกรอบ" : "เล่นต่อเนื่อง"}
            </button>
          </div>
        </section>
        <CalcSheet step={flow.steps[position - 1]} reveal={reveal} hidden={phase === "moving"} />
        <ResultPanel flow={flow} reveal={reveal} onPick={(tile) => say([tileLine(tile)])} />
        <ValueFlight flow={flow} reveal={reveal} spots={spots} />
      </div>
    </main>
  );
}
