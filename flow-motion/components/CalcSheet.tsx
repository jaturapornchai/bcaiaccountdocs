import type { Step } from "../flows/types.ts";
import type { Reveal } from "../lib/reveal.ts";
import { showAmount } from "./ResultPanel.tsx";

/** วิธีคำนวณของขั้นนี้ทีละบรรทัด ระหว่างดูภาพซ่อนไว้แต่คงที่ว่าง หน้าจอจึงไม่ขยับ */
export function CalcSheet({ step, reveal, hidden }: { step: Step | undefined; reveal: Reveal; hidden: boolean }) {
  if (!step?.calc?.length) return null;
  return (
    <section className="calc" aria-label="วิธีคำนวณ" data-hidden={hidden}>
      <h2>วิธีคำนวณ</h2>
      <ol>
        {step.calc.map((line, index) => (
          <li key={line.label} className="line" data-calc={index} data-seen={reveal.seen("calc", index)}
            data-now={reveal.now("calc", index)}>
            <span>{line.label}</span>
            <span>{line.formula} = {line.before && `${line.before} ปัดเป็น `}<b>{showAmount(line, line.result)}</b> {line.unit}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
