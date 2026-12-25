import type { Example, Mode, UseCase } from "./read.ts";
import { loadCases, SYSTEMS } from "./systems.ts";
import type { SystemId } from "./systems.ts";

const pick = (id: string) => { location.hash = id; };
const pickSystem = (system: SystemId) => { void loadCases(system).then((cases) => pick(cases[0].id)); };

function Segment({ label, value, options, onChange }: {
  label: string; value: string; options: { value: string; text: string }[]; onChange: (value: string) => void;
}) {
  return (
    <div className="choice" data-look="segment" role="group" aria-label={label}>
      <span className="choice-label">{label}</span>
      <div className="choice-options">
        {options.map((option) => (
          <button key={option.value} type="button" aria-pressed={option.value === value}
            onClick={() => option.value !== value && onChange(option.value)}>{option.text}</button>
        ))}
      </div>
    </div>
  );
}

interface PickerProps {
  system: SystemId; cases: UseCase[]; source: UseCase; example: Example;
  /** null = กรณีนี้ลงบัญชีเหมือนกันทั้งสองวิธี ไม่ต้องให้เลือก */
  mode: Mode | null;
  onMode: (mode: Mode) => void;
}

/** เลือกระบบ กรณี และตัวอย่าง ที่เลือกอยู่เก็บท้าย URL คู่มือจึงลิงก์มาที่กรณีนั้นได้ตรง */
export function CasePicker({ system, cases, source, example, mode, onMode }: PickerProps) {
  const at = cases.indexOf(source);
  return (
    <>
      <label className="pick">ระบบ
        <select value={system} onChange={(event) => pickSystem(event.target.value as SystemId)}>
          {Object.entries(SYSTEMS).map(([id, { name }]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <label className="pick wide">กรณี
        <select value={source.id} onChange={(event) => pick(event.target.value)}>
          {cases.map(({ id, title }) => <option key={id} value={id}>{id} · {title}</option>)}
        </select>
      </label>
      <div className="steps" role="group" aria-label="เปลี่ยนกรณี">
        <button type="button" disabled={at === 0} onClick={() => pick(cases[at - 1].id)}>‹ กรณีก่อน</button>
        <button type="button" disabled={at === cases.length - 1} onClick={() => pick(cases[at + 1].id)}>กรณีถัดไป ›</button>
      </div>
      {source.examples.length > 1 && (
        <Segment label="ตัวอย่าง" value={example.id} onChange={pick}
          options={source.examples.map(({ id }, index) => ({ value: id, text: `${index + 1}` }))} />
      )}
      {mode && (
        <Segment label="ลงบัญชีแบบ" value={mode} onChange={(value) => onMode(value as Mode)}
          options={[{ value: "perpetual", text: "ต่อเนื่อง (Perpetual)" }, { value: "periodic", text: "สิ้นงวด (Periodic)" }]} />
      )}
    </>
  );
}
