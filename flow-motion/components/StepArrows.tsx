import { useEffect, useRef } from "react";

interface ArrowProps { position: number; last: number; onGo: (position: number) => void }

const typing = (target: EventTarget | null) => target instanceof HTMLElement && target.closest("input, select, textarea, [contenteditable]") !== null;

/** ลูกศรซ้ายขวาบนภาพและบนคีย์บอร์ด ไปผลจบของขั้นข้างๆ ทันที จึงสลับไปมาเพื่อเทียบสองขั้นได้ */
export function StepArrows({ position, last, onGo }: ArrowProps) {
  const go = useRef(onGo);
  go.current = onGo;
  const at = useRef({ position, last });
  at.current = { position, last };
  const move = (by: number) => {
    const target = at.current.position + by;
    if (target >= 0 && target <= at.current.last) go.current(target);
  };
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || typing(event.target) || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      move(event.key === "ArrowRight" ? 1 : -1);
    };
    // คลิกเมาส์แล้วปล่อยโฟกัส ไม่อย่างนั้นพอกดลูกศร กรอบโฟกัสจะค้างอยู่ที่ขั้นเดิม ส่วนคนที่ใช้แป้น Tab ยังเห็นกรอบตามปกติ
    const release = (event: MouseEvent) => {
      if (event.detail > 0 && event.target instanceof Element) event.target.closest<HTMLElement>(".stage button")?.blur();
    };
    addEventListener("keydown", press);
    addEventListener("click", release);
    return () => {
      removeEventListener("keydown", press);
      removeEventListener("click", release);
    };
  }, []);
  return (
    <>
      <button type="button" className="step-arrow" data-side="left" onClick={() => move(-1)} disabled={position === 0}
        aria-label="ดูผลของขั้นก่อนหน้า" title="ขั้นก่อนหน้า (ปุ่ม ←)">‹</button>
      <button type="button" className="step-arrow" data-side="right" onClick={() => move(1)} disabled={position === last}
        aria-label="ดูผลของขั้นถัดไป" title="ขั้นถัดไป (ปุ่ม →)">›</button>
    </>
  );
}
