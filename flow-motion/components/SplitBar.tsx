import { useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";

const KEY = "bc-case-split";
const HALF = 50;
/** แต่ละฝั่งแคบสุดเท่านี้ ให้ตรงกับ minmax ของ .board ใน cases.css */
const NARROWEST = 360;

const saved = () => {
  try {
    const value = Number(localStorage.getItem(KEY));
    return value > 0 && value < 100 ? value : HALF;
  } catch { return HALF; }
};

/** เส้นกลางจอกว้าง ลากหรือกดลูกศรเพื่อแบ่งพื้นที่สองฝั่ง ดับเบิลคลิกกลับไปครึ่งต่อครึ่ง จำไว้ใช้กับทุกกรณี */
export function SplitBar() {
  const bar = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState(HALF);
  // เขียนลงกรอบโดยตรง ฉากสามมิติจึงไม่ต้องวาดใหม่ทั้งหน้าทุกครั้งที่เส้นขยับ
  const put = (value: number, keep = true) => {
    const board = bar.current!.parentElement!;
    const least = Math.min(HALF, (NARROWEST / Math.max(1, board.clientWidth)) * 100);
    const next = Math.round(Math.min(100 - least, Math.max(least, value)) * 10) / 10;
    board.style.setProperty("--left", `${next}fr`);
    board.style.setProperty("--right", `${100 - next}fr`);
    setLeft(next);
    if (keep) try { localStorage.setItem(KEY, String(next)); } catch {}
  };
  useLayoutEffect(() => put(saved(), false), []);

  const drag = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const { left: from, width } = event.currentTarget.parentElement!.getBoundingClientRect();
    put(((event.clientX - from) / width) * 100);
  };
  const press = (event: KeyboardEvent) => {
    const to = { ArrowLeft: left - 2, ArrowRight: left + 2, Home: 0, End: 100, Enter: HALF }[event.key];
    if (to === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
    // ลูกศรบนเส้นนี้ขยับจอ ไม่เปลี่ยนขั้น
    event.preventDefault();
    event.stopPropagation();
    put(to);
  };
  return (
    <div ref={bar} className="split-bar" role="separator" aria-orientation="vertical" tabIndex={0}
      aria-label="ปรับความกว้างสองฝั่ง" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(left)}
      title="ลากเพื่อปรับความกว้าง · ดับเบิลคลิกให้เท่ากัน"
      onPointerDown={(event) => { if (event.button === 0) event.currentTarget.setPointerCapture(event.pointerId); }}
      onPointerMove={drag} onDoubleClick={() => put(HALF)} onKeyDown={press} />
  );
}
