import { useEffect, useRef } from "react";
import type { Flow } from "../flows/types.ts";

/** ฉากเดียวกันที่ต่างกันแค่วิธีลงบัญชี มีรหัสเดียวกันเมื่อตัดชื่อวิธีออก */
const sceneOf = ({ id }: Flow) => id.replace(/-(perpetual|periodic)$/, "");

/** สลับวิธีลงบัญชีหรือประเภทภาษีแล้วอยู่ที่ขั้นเดิม จะได้เทียบสองวิธีได้ทันที ส่วนเปลี่ยนกรณีเริ่มที่เรื่องย่อ */
export function useKeptStep(flow: Flow, position: number, scene = sceneOf(flow)): () => number {
  const seen = useRef({ flow, position, scene });
  const kept = () => {
    const was = seen.current;
    if (was.flow === flow || was.scene !== scene) return 0;
    const step = was.flow.steps[was.position - 1];
    return step ? Math.max(0, flow.steps.findIndex(({ id }) => id === step.id)) + 1 : 0;
  };
  const read = useRef(kept);
  read.current = kept;
  // ต้องจดหลังจากผู้เรียกอ่านขั้นเดิมไปแล้ว จึงรอให้ effect ของรอบนี้จบก่อน
  useEffect(() => { queueMicrotask(() => { seen.current = { flow, position, scene }; }); });
  return useRef(() => read.current()).current;
}
