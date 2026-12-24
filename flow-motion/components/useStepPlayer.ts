import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Flow, Step } from "../flows/types.ts";
import { stepLength } from "../lib/motion.ts";
import { opening, playFor, playLength, revealCues } from "../lib/reveal.ts";
import type { Phase, Play } from "../lib/reveal.ts";

const AUTO_START_MS = 700;
const AUTO_PAUSE_MS = 1500;

interface PlayerOptions {
  flow: Flow;
  motion: boolean;
  /** ยังไม่ขึ้นขั้นถัดไปเอง เช่น เสียงบรรยายยังพูดไม่จบ */
  hold: boolean;
  /** เรียกทุกครั้งที่เปิดขั้น พร้อมขั้นถัดไปถ้ามี */
  onStep: (step: Step, next: Step | undefined) => void;
}

/** คุมการเดินทีละขั้น: เดินหน้าเล่นภาพแล้วเผยผลลัพธ์ ถอยหลังหรือกระโดดข้ามแสดงผลจบขั้นทันที */
export function useStepPlayer({ flow, motion, hold, onStep }: PlayerOptions) {
  const [held, setPlay] = useState<Play>(() => opening(flow));
  const play = playFor(held, flow);
  const [auto, setAuto] = useState(false);
  const clock = useRef(Infinity);
  const animated = useRef(motion);
  animated.current = motion;
  const announce = useRef(onStep);
  announce.current = onStep;
  const last = flow.steps.length;

  const show = useCallback((position: number, animate: boolean, quiet = false) => {
    const moving = animate && animated.current && position > 0;
    if (position > 0 && !quiet) announce.current(flow.steps[position - 1], flow.steps[position]);
    setPlay((now) => ({
      flow, position, run: now.run + 1, phase: moving ? "moving" : "done", beat: moving ? 0 : Infinity,
    }));
  }, [flow]);

  useLayoutEffect(() => {
    if (play.phase !== "moving") {
      clock.current = Infinity;
      return;
    }
    const { position, run } = play;
    const resultAt = stepLength(flow.steps[position - 1]);
    const cues = revealCues(flow, position).map((cue) => resultAt + cue.at);
    const length = playLength(flow, position);
    const reach = (phase: Phase, beat: number) =>
      setPlay((now) => (now.run === run ? { ...now, phase, beat } : now));
    let time = 0;
    let before = performance.now();
    let seen = -1;
    clock.current = 0;
    const tick = (now: number) => {
      // แท็บที่ถูกพักไว้จะกลับมาเล่นต่อจากเดิม ไม่กระโดดข้ามภาพ
      time += Math.min((now - before) / 1000, 0.25);
      before = now;
      clock.current = time;
      if (time >= length) {
        clock.current = Infinity;
        reach("done", Infinity);
        return;
      }
      const beat = cues.filter((at) => time >= at).length;
      if (time >= resultAt && beat !== seen) {
        seen = beat;
        reach("reveal", beat);
      }
      frame = requestAnimationFrame(tick);
    };
    let frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // เริ่มนับใหม่เฉพาะเมื่อสั่งแสดงขั้นใหม่ ไม่ใช่ทุกครั้งที่ phase เปลี่ยน
  }, [play.run, flow]);

  useEffect(() => {
    if (!auto || hold || play.phase !== "done") return;
    if (play.position >= last) {
      setAuto(false);
      return;
    }
    const wait = setTimeout(() => show(play.position + 1, true), play.position === 0 ? AUTO_START_MS : AUTO_PAUSE_MS);
    return () => clearTimeout(wait);
  }, [auto, hold, play, last, show]);

  return { ...play, last, auto, setAuto, show, clock };
}
