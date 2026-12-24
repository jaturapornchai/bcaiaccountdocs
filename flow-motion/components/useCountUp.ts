import { useEffect, useRef, useState } from "react";

const DURATION_MS = 600;

/** ไล่ตัวเลขจากค่าเดิมไปค่าใหม่หลังรอ delay มิลลิวินาที ค่าที่หยุดแสดงคือค่าจริงเสมอ */
export function useCountUp(target: bigint, animate: boolean, delay = 0): bigint {
  const [shown, setShown] = useState(target);
  const current = useRef(target);
  useEffect(() => {
    const from = current.current;
    if (!animate || from === target) {
      current.current = target;
      setShown(target);
      return;
    }
    const begin = performance.now() + delay;
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - begin) / DURATION_MS));
      const part = BigInt(Math.round((1 - (1 - t) ** 3) * 1000));
      current.current = t === 1 ? target : from + ((target - from) * part) / 1000n;
      setShown(current.current);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    let frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, animate, delay]);
  return shown;
}
