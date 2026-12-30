import wiki from "../cases/variants/wiki.json";
import type { FlowDoc } from "../lib/chart.ts";

interface Value { name: string; does: string; see?: string }
interface Option { name: string; normal: string; values: Value[] }
const OPTIONS = wiki.options as Record<string, Option>;
const PAPERS = wiki.papers as Record<string, { name: string; ops: string[] }>;
/** มีปุ่มสลับอยู่บนหน้านี้แล้ว จึงขึ้นท้ายสุด */
const SWITCHED = ["op-201", "op-301"];
const FEW = 3;

export const paperOf = ({ kind }: FlowDoc) => (kind ? { ...PAPERS[kind], href: `../flow/options.html#${kind}` } : null);

interface Props { example: string; docs: FlowDoc[]; position: number; settings: { id: string; value: string }[]; now: Record<string, string> }

/** ตัวเลือกของระบบที่มีผลกับเอกสารของขั้นนี้: ตอนนี้ตั้งแบบไหน ถ้าเปลี่ยนแล้วเกิดอะไร และกดไปดูตัวอย่างแบบนั้น */
export function StepOptions({ example, docs, position, settings, now }: Props) {
  const doc = docs.find(({ steps }) => steps.includes(position));
  const paper = doc && paperOf(doc);
  if (!paper) return null;
  const set = new Map(settings.map(({ id, value }) => [id, value]));
  const rank = (op: string) => (set.get(op) ? 0 : set.has(op) ? 1 : SWITCHED.includes(op) ? 3 : 2);
  const ops = [...paper.ops].sort((a, b) => rank(a) - rank(b));
  const must = ops.filter((op) => rank(op) === 0).length;
  const shown = ops.slice(0, Math.max(FEW, must));
  return (
    <section className="step-options">
      <h2>ตัวเลือกที่มีผลกับ{paper.name} <a href={paper.href}>{ops.length > shown.length ? `ดูครบ ${ops.length} ตัว` : "ดูใน wiki"}</a></h2>
      <ul>
        {shown.map((op) => {
          const { name, normal, values } = OPTIONS[op];
          const value = now[op] ?? (set.get(op) || normal);
          const current = values.find((item) => item.name === value);
          return (
            <li key={op}>
              <a href={`../flow/options.html?ex=${example}#${op}`}>{name}</a>
              {current && <p><b>ตอนนี้ {current.name}{current.name === normal && " (ปกติ)"}</b> {current.does}</p>}
              {values.filter((item) => item !== current).map((item) => (
                <p key={item.name} className="other"><b>{current ? "ถ้าเป็น " : ""}{item.name}</b> {item.does}{item.see && item.see !== example && <> <a href={`#${item.see}`}>▶ {item.see}</a></>}</p>
              ))}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
