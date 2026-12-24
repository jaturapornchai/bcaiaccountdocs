import type { Flow } from "../flows/types.ts";
import { happenings, stepLength } from "./motion.ts";
import type { Happening } from "./motion.ts";
import { FLIGHT_MS, revealCues } from "./reveal.ts";
import type { Cue } from "./reveal.ts";

interface Sound {
  /** คำสั่งที่ส่งให้ ElevenLabs */
  prompt: string;
  /** ความยาวที่ขอ ต่ำสุด 0.5 วินาที */
  seconds: number;
  /** ความดังเทียบกับเสียงดังสุด 0 ถึง 1 เสียงที่ดังถี่ต้องเบากว่า */
  level: number;
}

export const SOUNDS = {
  print: { seconds: 0.8, level: 0.35, prompt: "Office laser printer feeding out one sheet of paper, short smooth roller whir, close up, dry, no voices" },
  paper: { seconds: 1, level: 0.3, prompt: "A single sheet of paper swishing softly through the air, close up, dry, no voices" },
  box: { seconds: 0.6, level: 0.5, prompt: "One cardboard box set down on a wooden surface, single soft low thud, close up, dry" },
  drive: { seconds: 5.5, level: 0.32, prompt: "Small delivery truck engine driving slowly at a steady low speed, heard from the roadside, calm, no horn, no music" },
  stamp: { seconds: 0.6, level: 0.7, prompt: "Rubber stamp pressed once onto paper on a wooden desk, single firm satisfying thunk, dry" },
  coin: { seconds: 0.8, level: 0.35, prompt: "One coin dropping into a metal cash box, single bright clink, close up, dry" },
  screen: { seconds: 2.2, level: 0.25, prompt: "Projector screen being lowered by a small electric motor, smooth quiet hum, then a soft stop" },
  tick: { seconds: 0.5, level: 0.22, prompt: "One soft calculator key click, very short, close up, dry" },
  land: { seconds: 0.5, level: 0.3, prompt: "One gentle rounded pop, a number landing in place in an app, very short, warm, pleasant" },
  write: { seconds: 0.5, level: 0.2, prompt: "One quick pencil stroke on paper, very short, close up, dry" },
  balance: { seconds: 1.2, level: 0.35, prompt: "Soft warm two-note success chime, short, gentle, calm" },
} satisfies Record<string, Sound>;
export type SoundName = keyof typeof SOUNDS;

export interface SoundCue {
  sound: SoundName;
  /** วินาทีนับจากเริ่มขั้น */
  at: number;
  /** เสียงที่ดังเท่าเวลาของภาพ เช่นรถวิ่ง */
  length?: number;
}

const HAPPENING_SOUND: Record<Happening["kind"], SoundName> = {
  print: "print", paper: "paper", box: "box", drive: "drive", stamp: "stamp", coin: "coin", screen: "screen",
};
/** ยอดดังเมื่อตัวเลขลอยถึงช่อง ไม่ใช่ตอนเริ่มลอย */
const REVEAL_SOUND: Partial<Record<Cue["kind"], { sound: SoundName; delay: number }>> = {
  calc: { sound: "tick", delay: 0 },
  tile: { sound: "land", delay: FLIGHT_MS / 1000 },
  line: { sound: "write", delay: 0 },
  balance: { sound: "balance", delay: 0 },
};

/** เสียงทั้งหมดของขั้นหนึ่ง เรียงตามเวลา ใช้เวลาเดียวกับภาพและการเผยผลลัพธ์ */
export function soundCues(flow: Flow, position: number): SoundCue[] {
  const step = flow.steps[position - 1];
  if (!step) return [];
  const scene = happenings(flow, position).map(({ kind, at, length }) => ({ sound: HAPPENING_SOUND[kind], at, length }));
  const resultAt = stepLength(step);
  const result = revealCues(flow, position).flatMap((cue) => {
    const found = REVEAL_SOUND[cue.kind];
    return found ? [{ sound: found.sound, at: resultAt + cue.at + found.delay }] : [];
  });
  return [...scene, ...result].sort((a, b) => a.at - b.at);
}

/** ไฟล์ที่ได้มาดังไม่เท่ากันและมักเงียบช่วงต้น หาจุดที่เสียงเริ่มจริงและตัวคูณให้ดังสุดเท่ากัน */
export function measure(samples: Float32Array, rate: number): { offset: number; gain: number } {
  const peak = samples.reduce((top, value) => Math.max(top, Math.abs(value)), 0);
  if (peak === 0) return { offset: 0, gain: 0 };
  const first = samples.findIndex((value) => Math.abs(value) > peak * 0.1);
  return { offset: Math.max(0, first / rate - 0.01), gain: 1 / peak };
}
