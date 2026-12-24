import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { measure } from "../lib/sound.ts";

const FADE = 0.12;
/** ระหว่างบรรยาย เสียงประกอบเบาลงเหลือเท่านี้ */
const DUCKED = 0.35;

export interface Clip { buffer: AudioBuffer; offset: number; gain: number }
export interface Speaker {
  context: AudioContext;
  /** เสียงประกอบทุกเสียงผ่านตัวนี้ ปรับเบาพร้อมกันได้ */
  effects: GainNode;
  load: (file: string) => Promise<Clip>;
}
export interface Playing { stop: () => void; ended: Promise<void> }

function open(): Speaker {
  const context = new AudioContext();
  const effects = new GainNode(context);
  effects.connect(context.destination);
  const clips = new Map<string, Promise<Clip>>();
  const fetchClip = async (file: string): Promise<Clip> => {
    const response = await fetch(file);
    if (!response.ok) throw new Error(`เปิดเสียง ${file} ไม่ได้ (${response.status})`);
    const buffer = await context.decodeAudioData(await response.arrayBuffer());
    return { buffer, ...measure(buffer.getChannelData(0), buffer.sampleRate) };
  };
  return {
    context, effects,
    load: (file) => {
      const clip = clips.get(file) ?? fetchClip(file);
      clips.set(file, clip);
      return clip;
    },
  };
}

/** เล่นหนึ่งเสียง หยุดแบบค่อยๆ เบา length = วินาทีที่ให้ดัง ถ้าไม่ใส่เล่นจนจบไฟล์ */
export function play(context: AudioContext, { buffer, offset, gain }: Clip, output: AudioNode, level: number, length?: number): Playing {
  const source = new AudioBufferSourceNode(context, { buffer });
  const volume = new GainNode(context, { gain: gain * level });
  source.connect(volume).connect(output);
  const fadeAt = (time: number) => {
    volume.gain.setTargetAtTime(0, time, FADE / 3);
    source.stop(time + FADE * 2);
  };
  const ended = new Promise<void>((done) => source.addEventListener("ended", () => done(), { once: true }));
  source.start(0, offset);
  if (length !== undefined) fadeAt(context.currentTime + length - FADE);
  return { stop: () => fadeAt(context.currentTime), ended };
}

export function duck({ context, effects }: Speaker, low: boolean) {
  effects.gain.setTargetAtTime(low ? DUCKED : 1, context.currentTime, 0.15);
}

/** เบราว์เซอร์ไม่ให้มีเสียงจนกว่าผู้ชมจะแตะหน้าเว็บครั้งแรก awake = เปิดเสียงได้แล้ว */
export function useSpeaker(needed: boolean): { speaker: RefObject<Speaker | null>; awake: boolean } {
  const speaker = useRef<Speaker | null>(null);
  const [awake, setAwake] = useState(false);
  useEffect(() => {
    if (!needed) return;
    const made = open();
    const { context } = made;
    speaker.current = made;
    const check = () => setAwake(context.state === "running");
    const wake = () => { if (context.state === "suspended") void context.resume(); };
    check();
    context.addEventListener("statechange", check);
    addEventListener("pointerdown", wake);
    addEventListener("keydown", wake);
    return () => {
      speaker.current = null;
      setAwake(false);
      context.removeEventListener("statechange", check);
      removeEventListener("pointerdown", wake);
      removeEventListener("keydown", wake);
      void context.close();
    };
  }, [needed]);
  return { speaker, awake };
}

/** สวิตช์ที่จำค่าไว้ในเครื่องผู้ชม เปิดไว้ตั้งแต่แรก */
export function useSavedSwitch(key: string): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(true);
  useEffect(() => {
    try { setOn(localStorage.getItem(key) !== "off"); } catch {}
  }, [key]);
  return [on, (next) => {
    setOn(next);
    try { localStorage.setItem(key, next ? "on" : "off"); } catch {}
  }];
}
