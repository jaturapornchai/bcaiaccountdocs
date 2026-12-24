import { useEffect } from "react";
import type { RefObject } from "react";
import type { Flow } from "../flows/types.ts";
import { soundCues, SOUNDS } from "../lib/sound.ts";
import type { SoundCue, SoundName } from "../lib/sound.ts";
import { play } from "./useSpeaker.ts";
import type { Clip, Speaker } from "./useSpeaker.ts";

/** เสียงที่ช้ากว่าภาพเกินนี้ข้ามไป ไม่ดังตามหลัง */
const LATE = 0.25;

/** คิวเสียงของขั้น พร้อมไฟล์ที่เปิดแล้ว ไฟล์ที่ยังเปิดไม่เสร็จจะเงียบไป */
function openClips({ load }: Speaker, files: SoundName[]) {
  const clips = new Map<SoundName, Clip>();
  for (const name of files) load(`sounds/${name}.mp3`).then((clip) => clips.set(name, clip), console.error);
  return clips;
}

/** เสียงประกอบ ใช้นาฬิกาเดียวกับภาพ จึงดังตรงจังหวะและเงียบเมื่อภาพหยุด */
export function useSound(
  files: SoundName[], on: boolean, speaker: RefObject<Speaker | null>, awake: boolean,
  flow: Flow, position: number, run: number, clock: RefObject<number>,
) {
  useEffect(() => {
    const output = speaker.current;
    if (!on || !awake || !output || !Number.isFinite(clock.current)) return;
    const { context, effects } = output;
    const clips = openClips(output, files);
    const cues = soundCues(flow, position).filter((cue) => cue.at >= clock.current);
    const stops: (() => void)[] = [];
    const start = ({ sound, length, at }: SoundCue) => {
      const clip = clips.get(sound);
      if (clip && clock.current - at < LATE) stops.push(play(context, clip, effects, SOUNDS[sound].level, length).stop);
    };
    let next = 0;
    const tick = () => {
      const time = clock.current;
      for (; next < cues.length && cues[next].at <= time; next += 1) start(cues[next]);
      if (next < cues.length && Number.isFinite(time)) frame = requestAnimationFrame(tick);
    };
    let frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      if (context.state === "running") stops.forEach((stop) => stop());
    };
  }, [files, on, awake, speaker, flow, position, run, clock]);
}
