import type { ReactNode } from "react";

interface ControlProps {
  position: number;
  last: number;
  motion: boolean;
  /** ภาพหรือผลลัพธ์ของขั้นนี้กำลังเดินแบบเต็ม ไม่ใช่แบบสั้น */
  playing: boolean;
  paused: boolean;
  auto: boolean;
  onRestart: () => void;
  onBack: () => void;
  /** ขยับสั้นๆ แล้วแสดงผลของขั้นถัดไป */
  onNext: () => void;
  /** ข้ามภาพที่กำลังเล่น ไปดูผลของขั้นนี้ทันที */
  onResult: () => void;
  onReplay: () => void;
  onPause: (paused: boolean) => void;
  onAuto: () => void;
  /** ใช้แทนปุ่มเดินหน้าเมื่อถึงขั้นสุดท้าย */
  after?: ReactNode;
}

/** ปุ่มคุมภาพ: เดินทีละขั้นแบบสั้น หรือเล่นเต็มแล้วหยุดกลางทางได้ */
export function StepControls(props: ControlProps) {
  const { position, last, motion, playing, paused, auto, after } = props;
  const held = paused && (playing || auto);
  return (
    <div className="controls">
      <button type="button" onClick={props.onRestart} disabled={position === 0}>เริ่มใหม่</button>
      <button type="button" onClick={props.onBack} disabled={position === 0}>ย้อนกลับ</button>
      {playing
        ? <button type="button" className="primary" onClick={props.onResult}>ดูผลเลย</button>
        : position === last && after
          ? after
          : <button type="button" className="primary" onClick={props.onNext} disabled={position === last}>เดินหน้า</button>}
      {playing || auto
        ? <button type="button" aria-pressed={held} onClick={() => props.onPause(!held)}>{held ? "▶ เล่นต่อ" : "⏸ หยุด"}</button>
        : <button type="button" onClick={props.onReplay} disabled={position === 0 || !motion}>▶ เล่นขั้นนี้</button>}
      <button type="button" aria-pressed={auto} onClick={props.onAuto}>
        {auto ? "กดเองทีละขั้น" : position === last ? "เล่นอีกรอบ" : "เล่นทุกขั้น"}
      </button>
    </div>
  );
}
