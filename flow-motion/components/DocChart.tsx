import { useEffect, useMemo, useRef, useState } from "react";
import { layoutOf } from "../lib/chart.ts";
import type { DocStatus, FlowDoc } from "../lib/chart.ts";
import { StatusPill } from "./DocStates.tsx";

interface Props { docs: FlowDoc[]; position: number; dates?: string[]; facts: string[]; status?: DocStatus; onPick: (position: number) => void }

const CARD = { width: 224, height: 150 };
const GAP = { x: 54, y: 16 };
const EDGE = 16;

/** Flow เอกสาร: ใบต้นทางอยู่ซ้าย ใบที่ดึงหรืออ้างต่ออยู่ขวา กดกล่องเพื่อไปขั้นของใบนั้น */
export function DocChart({ docs, position, dates, facts, status, onPick }: Props) {
  const { spots, columns, rows, loose } = useMemo(() => layoutOf(docs), [docs]);
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(700);
  useEffect(() => {
    const view = box.current;
    if (!view) return;
    const watch = new ResizeObserver(() => setRoom(view.clientWidth));
    watch.observe(view);
    return () => watch.disconnect();
  }, []);
  const wide = Math.max(columns * (CARD.width + GAP.x) - GAP.x + EDGE * 2, 0);
  // ย่อให้เห็นทั้งสายในจอเดียวก่อน ถ้าเล็กจนอ่านยากจึงให้เลื่อน
  const zoom = Math.min(1, Math.max(0.74, room / Math.max(wide, 1)));
  const space = Math.max(wide, room / zoom - 2);
  const across = Math.max(1, Math.floor((room / zoom - EDGE) / (CARD.width + GAP.y)));
  const top = rows ? rows * (CARD.height + GAP.y) + EDGE : 0;
  const lead = loose.length > 0 ? 34 : 0;
  const at = docs.map((_, index) => {
    const alone = loose.indexOf(index);
    if (alone < 0) return { x: EDGE + spots[index].column * (CARD.width + GAP.x), y: EDGE + spots[index].row * (CARD.height + GAP.y) };
    return { x: EDGE + (alone % across) * (CARD.width + GAP.y), y: top + lead + 8 + Math.floor(alone / across) * (CARD.height + GAP.y) };
  });
  const height = Math.max(0, ...at.map(({ y }) => y)) + CARD.height + EDGE;
  const now = docs.findIndex(({ steps }) => steps.includes(position));
  const spot = now < 0 ? undefined : at[now];
  const [left, down] = [spot?.x, spot?.y];
  useEffect(() => {
    const view = box.current;
    if (!view) return;
    if (left === undefined || down === undefined) { if (position === 0) view.scrollTo({ left: 0, top: 0 }); return; }
    view.scrollTo({ left: (left + CARD.width / 2) * zoom - view.clientWidth / 2, top: (down + CARD.height / 2) * zoom - view.clientHeight / 2, behavior: "smooth" });
  }, [left, down, zoom, position]);
  const born = ({ steps }: FlowDoc) => steps[0] ?? 0;
  const states = new Map((status?.rows[Math.min(position, status.rows.length - 1)] ?? []).map((item) => [item.doc || item.name, item]));
  const nameOf = ({ doc, name }: FlowDoc) => doc || name;
  if (!docs.length) return <div className="doc-chart"><p className="chart-empty">กรณีนี้เป็นการตั้งค่า ไม่มีเอกสารที่ส่งต่อกัน</p></div>;
  return (
    <div className="doc-chart" ref={box} role="region" aria-label="Flow เอกสาร" tabIndex={0}>
      <div className="chart-space" style={{ width: space, height, zoom }}>
        <svg width={space} height={height} aria-hidden="true">
          <defs>
            {(["pull", "undo"] as const).map((name) => (
              <marker key={name} id={`tip-${name}`} className={`tip-${name}`} viewBox="0 0 8 8" refX="7" refY="4" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" orient="auto"><path d="M0,0 L8,4 L0,8 z" /></marker>
            ))}
          </defs>
          {docs.flatMap(({ from, blocked }, child) => from.map(({ at: parent, step, undo, until }) => {
            const [x1, y1, x2, y2] = [at[parent].x + CARD.width, at[parent].y + CARD.height / 2, at[child].x - 3, at[child].y + CARD.height / 2];
            const turn = x2 - GAP.x / 2;
            const kind = undo || blocked ? "undo" : "pull";
            const path = y1 === y2 && x2 - x1 > GAP.x ? `M${x1},${y1 - 20} C${x1 + 40},${y1 - CARD.height / 2 - 14} ${x2 - 40},${y1 - CARD.height / 2 - 14} ${x2},${y1 - 20}` : `M${x1},${y1} H${turn} V${y2} H${x2}`;
            return <path key={`${parent}-${child}`} className="chart-link" data-kind={kind} data-state={position < step || (until && position >= until) ? "next" : step === position ? "now" : "done"} markerEnd={`url(#tip-${kind})`} d={path} />;
          }))}
        </svg>
        {loose.length > 0 && <p className="chart-loose" style={{ top }}>{loose.length < docs.length ? "ใบที่ไม่ได้อ้างถึงใบอื่น" : docs.length > 1 ? "เอกสารในเรื่องนี้ไม่ได้อ้างถึงกัน" : "เรื่องนี้มีเอกสารใบเดียว"}</p>}
        {docs.map((item, index) => {
          const { doc, name, steps, from, blocked } = item;
          const latest = steps.findLast((step) => step <= position) ?? steps[0];
          const state = blocked ? undefined : states.get(nameOf(item));
          const made = born(item) <= position;
          const sources = from.filter(({ step, until }) => step <= Math.max(position, born(item)) && !(until && position >= until)).map((link) => nameOf(docs[link.at]));
          const lines = [["เลขที่", doc], ["วันที่", steps.length ? dates?.[latest - 1] : ""], ["รายการ", steps.length ? facts[latest - 1] : "มีอยู่ก่อนเริ่มเรื่อง"], ["ต้นทาง", sources.join(", ")]].filter(([, text]) => text);
          return (
            <button key={index} type="button" className="chart-card" data-state={index === now ? "now" : made ? "done" : "next"} data-status={made ? state?.status : undefined} data-blocked={blocked}
              onClick={() => onPick(steps.length ? latest : 0)} aria-current={index === now ? "step" : undefined}
              style={{ left: at[index].x, top: at[index].y, width: CARD.width, height: CARD.height }}>
              <b title={name}>{steps.length > 0 && <i>{steps[0]}</i>}<span>{name}</span></b>
              <dl>{lines.map(([label, text]) => <div key={label} data-long={label === "รายการ"}><dt>{label}</dt><dd title={text}>{text}</dd></div>)}</dl>
              {made && (blocked ? <em className="doc-status" data-status="ยกเลิก">บันทึกไม่ได้</em> : state && <StatusPill item={state} />)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ChartLegend({ wide, onWide }: { wide: boolean; onWide: (wide: boolean) => void }) {
  return (
    <p className="chart-legend">
      <span>ดึงหรืออ้างต่อ</span><span data-kind="undo">ยกเลิก หรือบันทึกไม่ได้</span>
      <em>กดกล่องเพื่อดูใบนั้น</em>
      <button type="button" aria-pressed={wide} onClick={() => onWide(!wide)}>{wide ? "ย่อ" : "ขยายเต็มจอ"}</button>
    </p>
  );
}
