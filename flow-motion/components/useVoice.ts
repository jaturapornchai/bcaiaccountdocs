import { useCallback, useEffect, useMemo, useRef } from "react";
import type { RefObject } from "react";
import { voiceFile } from "../lib/narration.ts";
import { duck, play } from "./useSpeaker.ts";
import type { Speaker } from "./useSpeaker.ts";

const LEVEL = 0.9;
const pathOf = (line: string) => `voice/${voiceFile(line)}.mp3`;

/** เสียงบรรยาย พูดเรื่องล่าสุดที่กดเสมอ เรื่องเดิมหยุดทันที ประโยคที่ยังไม่มีไฟล์จะข้ามไป */
export function useVoice(
  files: string[], on: boolean, speaker: RefObject<Speaker | null>, awake: boolean, onSpeaking: (speaking: boolean) => void,
) {
  const known = useMemo(() => new Set(files), [files]);
  const turn = useRef(0);
  const stop = useRef<(() => void) | null>(null);
  /** เรื่องล่าสุดที่ยังไม่ได้พูด เพราะผู้ชมยังไม่ได้แตะหน้าจอ */
  const waiting = useRef<string[]>([]);

  const speak = useCallback(async (output: Speaker, lines: string[]) => {
    const mine = turn.current;
    const clips = lines.map((line) => output.load(pathOf(line)));
    // ไฟล์ที่เปิดไม่ได้แจ้งตอนถึงคิวของมัน ไม่แจ้งซ้ำตอนเตรียม
    for (const clip of clips) clip.catch(() => {});
    onSpeaking(true);
    duck(output, true);
    for (const clip of clips) {
      const sound = await clip;
      if (turn.current !== mine) return;
      const playing = play(output.context, sound, output.context.destination, LEVEL);
      stop.current = playing.stop;
      await playing.ended;
      if (turn.current !== mine) return;
    }
    duck(output, false);
    onSpeaking(false);
  }, [onSpeaking]);

  const say = useCallback((lines: string[]) => {
    turn.current += 1;
    stop.current?.();
    stop.current = null;
    onSpeaking(false);
    waiting.current = lines.filter((line) => known.has(voiceFile(line)));
    const output = speaker.current;
    if (output) duck(output, false);
    if (!on || !awake || !output || !waiting.current.length) return;
    speak(output, waiting.current).catch((error: unknown) => {
      console.error(error);
      onSpeaking(false);
    });
    waiting.current = [];
  }, [awake, known, on, onSpeaking, speak, speaker]);

  // เพิ่งแตะหน้าจอหรือเพิ่งเปิดเสียง พูดเรื่องที่ค้างอยู่ให้ทันที
  useEffect(() => {
    if (on && awake && waiting.current.length) say(waiting.current);
  }, [on, awake, say]);
  // ปิดเสียงบรรยายกลางประโยค หยุดทันที
  useEffect(() => {
    if (!on) say([]);
  }, [on, say]);

  /** เปิดไฟล์ของขั้นถัดไปไว้ก่อน เสียงจึงขึ้นพร้อมภาพ */
  const prepare = useCallback((lines: string[]) => {
    if (!on || !awake) return;
    for (const line of lines) if (known.has(voiceFile(line))) speaker.current?.load(pathOf(line)).catch(() => {});
  }, [awake, known, on, speaker]);
  return { say, prepare };
}
