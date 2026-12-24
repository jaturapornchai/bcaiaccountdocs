import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { buildFlow, FIRST_VARIANT, GROUPS, groupsFor, JOBS, readSelection } from "../flows/cases.ts";
import type { Job, Selection } from "../flows/cases.ts";
import type { Flow } from "../flows/types.ts";
import { optionLine } from "../lib/narration.ts";

interface ChoiceProps {
  label: string;
  /** tabs = งานหลัก, pills = แบบของงาน, segment = ทางเลือกย่อย */
  look: "tabs" | "pills" | "segment";
  value: string;
  options: { value: string; text: string }[];
  onChange: (value: string, text: string) => void;
}

function Choice({ label, look, value, options, onChange }: ChoiceProps) {
  return (
    <div className="choice" data-look={look} role="group" aria-label={label}>
      {look === "segment" && <span className="choice-label">{label}</span>}
      <div className="choice-options">
        {options.map((option) => (
          <button key={option.value} type="button" aria-pressed={option.value === value}
            onClick={() => option.value !== value && onChange(option.value, option.text)}>{option.text}</button>
        ))}
      </div>
    </div>
  );
}

/** งานและแบบที่เลือกอยู่ เก็บไว้ท้าย URL เช่น #sales/return เพื่อให้คู่มือลิงก์มาที่แบบนั้นได้ตรง */
function useSelection(): Selection {
  const [selection, setSelection] = useState(() => readSelection(""));
  useEffect(() => {
    const read = () => setSelection(readSelection(location.hash));
    read();
    addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, []);
  return selection;
}

const JOB_OPTIONS = Object.entries(JOBS).map(([value, { name }]) => ({ value, text: name }));

/** ตัวเลือกงานและแบบ พร้อมขั้นตอนที่ตรงกับตัวเลือก กดแล้วพูดชื่อสิ่งที่เลือก */
export function useFlowChoice(say: (lines: string[]) => void): { flow: Flow; jobs: ReactNode; cases: ReactNode } {
  const selection = useSelection();
  const { job, kind } = selection;
  const [variant, setVariant] = useState(FIRST_VARIANT);
  const flow = useMemo(() => buildFlow(selection, variant), [selection, variant]);
  const { label, kinds } = JOBS[job as Job];
  const jobs = (
    <Choice label="งาน" look="tabs" value={job} options={JOB_OPTIONS}
      onChange={(next, text) => { say([text]); location.hash = next; }} />
  );
  const cases = (
    <>
      <Choice label={label} look="pills" value={kind} options={Object.entries(kinds).map(([value, text]) => ({ value, text }))}
        onChange={(next, text) => { say([optionLine(label, text)]); location.hash = `${job}/${next}`; }} />
      {groupsFor(selection).map((group) => (
        <Choice key={group} label={GROUPS[group].label} look="segment" value={variant[group]} options={GROUPS[group].options}
          onChange={(next, text) => {
            say([optionLine(GROUPS[group].label, text)]);
            setVariant((now) => ({ ...now, [group]: next }));
          }} />
      ))}
    </>
  );
  return { flow, jobs, cases };
}
