import type { Example, UseCase } from "./read.ts";
import type { VatType } from "./vat.ts";
import { loadCases, SYSTEMS } from "./systems.ts";
import type { SystemId } from "./systems.ts";

const pick = (id: string) => { location.hash = id; };
const pickSystem = (system: SystemId) => { void loadCases(system).then((cases) => pick(cases[0].id)); };

export function Segment({ label, value, options, onChange }: {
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
}

/** เลือกระบบ กรณี และตัวอย่าง ที่เลือกอยู่เก็บท้าย URL คู่มือจึงลิงก์มาที่กรณีนั้นได้ตรง */
export function CasePicker({ system, cases, source, example }: PickerProps) {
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
      {source.examples.length > 1 && !source.choice && !namedExamples(source) && (
        <Segment label="ตัวอย่าง" value={example.id} onChange={pick}
          options={source.examples.map(({ id }, index) => ({ value: id, text: `${index + 1}` }))} />
      )}
      {namedExamples(source) && <div className="example-switch"><ExampleSwitch source={source} example={example} /></div>}
    </>
  );
}

/** ชื่อตัวอย่างสั้นพอจะอยู่บนปุ่ม จึงเห็นความต่างก่อนกด เช่น ใช้ระบบอนุมัติ กับ ไม่ใช้ระบบอนุมัติ */
export const namedExamples = (source: UseCase) => source.examples.length > 1 && !source.choice && source.examples.every(({ title }) => title && title.length <= 42);

function ExampleSwitch({ source, example }: Pick<PickerProps, "source" | "example">) {
  return (
    <Segment label="ตัวอย่าง" value={example.id} onChange={pick}
      options={source.examples.map(({ id, title }, index) => ({ value: id, text: `${index + 1}. ${title}` }))} />
  );
}

/** ปุ่มประเภทภาษี ใช้ในทุกกรณีที่มีบิล เปลี่ยนแล้วอยู่ขั้นเดิม */
export function VatSwitch({ names, value, onChange }: { names: VatType[]; value: VatType; onChange: (type: VatType) => void }) {
  return <Segment label="ประเภทภาษี" value={value} options={names.map((name) => ({ value: name, text: name }))} onChange={(name) => onChange(name as VatType)} />;
}

/** ปุ่มสลับค่าของตัวเลือก เช่น ประเภทภาษี ขั้นและราคาที่พิมพ์เหมือนกันทุกแบบ ต่างกันที่ผล */
export function ChoiceSwitch({ source, example }: Pick<PickerProps, "source" | "example">) {
  return (
    <Segment label={source.choice!} value={example.id} onChange={pick}
      options={source.examples.map(({ id, option }) => ({ value: id, text: option! }))} />
  );
}
