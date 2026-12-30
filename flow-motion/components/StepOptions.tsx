import { useEffect, useRef, useState } from "react";
import wiki from "../cases/variants/wiki.json";

interface Value { name: string; does: string; see?: string }
interface Option { name: string; normal: string; care: string[]; values: Value[] }
const { options: OPTIONS, papers: PAPERS, steps: STEPS } = wiki as unknown as {
  options: Record<string, Option>;
  papers: Record<string, { name: string; count: number }>;
  /** ตัวอย่าง > ขั้น > option > ค่า */
  steps: Record<string, Record<string, Record<string, string>>>;
};

/** option หนึ่งตัวกับค่าที่ตั้งไว้ ค่าที่มี | คือเรื่องที่เทียบหลายค่า */
export interface Used { op: string; value: string }
/** ค่าที่ผู้อ่านสลับเองบนหน้านี้ เช่น ประเภทภาษี ใช้แทนค่าของเรื่อง */
export type Switched = Record<string, string>;

/** option ที่ขั้นนี้กำลังแสดงให้เห็น ไม่ใช่ทุกตัวที่มีผลกับเมนู */
export const usedAt = (example: string, step: number, now: Switched = {}): Used[] =>
  Object.entries(STEPS[example]?.[step] ?? {}).map(([op, value]) => ({ op, value: now[op] ?? value }));

/** ค่าทั้งหมดที่เรื่องนี้ใช้กับ option ตัวนั้น รวมทุกขั้น */
export const optionValue = (example: string, op: string) =>
  [...new Set(Object.values(STEPS[example] ?? {}).flatMap((sets) => sets[op]?.split("|") ?? []))].join("|");

const sayValue = (value: string) => value.split("|").join(" / ");

interface PopupProps { items: Used[]; example: string; kind?: string; onClose: () => void }

/** รายละเอียดของ option: ตอนนี้ตั้งแบบไหน ถ้าตั้งแบบอื่นเกิดอะไร แล้วไปหน้า option ต่อได้ */
function OptionPopup({ items, example, kind, onClose }: PopupProps) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { box.current?.showModal(); }, []);
  const paper = kind ? PAPERS[kind] : undefined;
  return (
    <dialog ref={box} className="option-popup" onClose={onClose} onClick={(event) => { if (event.target === box.current) box.current?.close(); }} aria-label="รายละเอียด option">
      <div>
        {items.map(({ op, value }) => {
          const { name, normal, care, values } = OPTIONS[op];
          const on = value.split("|");
          return (
            <section key={op}>
              <h2>{name}</h2>
              <ul>
                {[...values].sort((a, b) => Number(on.includes(b.name)) - Number(on.includes(a.name))).map((item) => (
                  <li key={item.name} data-on={on.includes(item.name)}>
                    <b>{item.name}{item.name === normal && <small>ค่าปกติ</small>}{on.includes(item.name) && <em>ใช้แบบนี้อยู่</em>}</b>
                    <p>{item.does}</p>
                    {item.see && item.see !== example && !on.includes(item.name) && <a href={`#${item.see}`} onClick={() => box.current?.close()}>▶ ดูตัวอย่าง {item.see}</a>}
                  </li>
                ))}
              </ul>
              {care.length > 0 && <p className="care">ระวัง: {care.join(" ")}</p>}
              <a className="go" href={`../flow/options.html?ex=${example}#${op}`}>ไปหน้า option นี้</a>
            </section>
          );
        })}
        <footer>
          {paper && <a href={`../flow/options.html#${kind}`}>เมนู{paper.name}ตั้ง option อะไรได้บ้าง ({paper.count})</a>}
          <button type="button" onClick={() => box.current?.close()}>ปิด</button>
        </footer>
      </div>
    </dialog>
  );
}

interface ListProps { title: string; items: Used[]; example: string; kind?: string }

/** ชื่อ option ที่ใช้ กดแล้วเปิดรายละเอียด */
export function UsedOptions({ title, items, example, kind }: ListProps) {
  const [open, setOpen] = useState<Used | null>(null);
  if (!items.length) return null;
  return (
    <>
    <section className="used-options">
      <h2>{title}</h2>
      <ul>
        {items.map((item) => (
          <li key={item.op}><button type="button" aria-haspopup="dialog" onClick={() => setOpen(item)}><b>{sayValue(item.value)}</b> {OPTIONS[item.op].name}</button></li>
        ))}
      </ul>
    </section>
    {open && <OptionPopup items={[open]} example={example} kind={kind} onClose={() => setOpen(null)} />}
    </>
  );
}

/** ป้ายบนกล่อง Flow ขึ้นเฉพาะใบที่ขั้นของมันใช้ option */
export function OptionMark({ items, example, kind }: Omit<ListProps, "title">) {
  const [open, setOpen] = useState(false);
  if (!items.length) return null;
  const names = items.map(({ op, value }) => `${sayValue(value)} ${OPTIONS[op].name}`).join(", ");
  return (
    <>
      <button type="button" className="chart-gear" aria-haspopup="dialog" title={`option ที่ใช้: ${names}`} aria-label={`option ที่ใช้: ${names}`} onClick={() => setOpen(true)}>⚙ {items.length > 1 ? `${items.length} option` : items[0].value.length > 6 ? "option" : items[0].value}</button>
      {open && <OptionPopup items={items} example={example} kind={kind} onClose={() => setOpen(false)} />}
    </>
  );
}
