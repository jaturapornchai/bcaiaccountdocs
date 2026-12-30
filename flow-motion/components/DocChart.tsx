import { useEffect, useMemo, useRef, useState } from "react";
import { bestLayout, CARD, cornerOf, fitOf, routeOf, sizeOf } from "../lib/chart.ts";
import type { DocStatus, FlowDoc } from "../lib/chart.ts";
import { StatusPill } from "./DocStates.tsx";
import { OptionMark, usedAt } from "./StepOptions.tsx";
import type { Switched } from "./StepOptions.tsx";

interface Props { example: string; now: Switched; docs: FlowDoc[]; position: number; dates?: string[]; facts: string[]; status?: DocStatus; onPick: (position: number) => void; wide: boolean; onWide: (wide: boolean) => void }

const [SMALLEST, LARGEST, NATURAL] = [0.25, 2, 1.12];
const born = ({ steps }: FlowDoc) => steps[0] ?? 0;
const nameOf = ({ doc, name }: FlowDoc) => doc || name;

/** Flow เอกสาร: วาดใบใหม่เมื่อถึงขั้นของมัน วางตามขนาดจอ แล้วย่อให้เห็นครบทุกใบเสมอ จนกว่าผู้ใช้จะซูมเอง */
export function DocChart({ example, now: switched, docs, position, dates, facts, status, onPick, wide, onWide }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ width: 700, height: 440 });
  useEffect(() => {
    const view = box.current;
    if (!view) return;
    const watch = new ResizeObserver(() => setRoom({ width: view.offsetWidth, height: view.offsetHeight }));
    watch.observe(view);
    return () => watch.disconnect();
  }, []);
  // ที่วางคิดจากทุกใบของเรื่อง ใบเดิมจึงไม่ย้ายที่เมื่อมีใบใหม่
  const { cells } = useMemo(() => bestLayout(docs, room), [docs, room]);
  const drawn = docs.map((item) => born(item) <= position);
  const shown = cells.filter((_, at) => drawn[at]);
  const [columns, rows] = [Math.max(0, ...shown.map(({ column }) => column + 1)), Math.max(0, ...shown.map(({ row }) => row + 1))];
  const fit = Math.min(NATURAL, fitOf(columns || 1, rows || 1, room));
  const [own, setOwn] = useState<{ docs: FlowDoc[]; zoom: number } | null>(null);
  const picked = own?.docs === docs ? own.zoom : null;
  const zoom = picked ?? fit;
  const setZoom = (value: number) => setOwn({ docs, zoom: Math.min(LARGEST, Math.max(SMALLEST, value)) });
  const { width, height } = sizeOf(columns, rows);
  const now = docs.findIndex(({ steps }) => steps.includes(position));
  const spot = now < 0 ? undefined : cornerOf(cells[now]);
  const [left, top] = [spot?.x, spot?.y];
  // ซูมเองแล้วภาพใหญ่กว่าจอ เลื่อนไปหาใบของขั้นนี้ให้
  useEffect(() => {
    const view = box.current;
    if (!view || picked === null || left === undefined || top === undefined) return;
    view.scrollTo({ left: (left + CARD.width / 2) * picked - view.clientWidth / 2, top: (top + CARD.height / 2) * picked - view.clientHeight / 2, behavior: "smooth" });
  }, [left, top, picked]);
  const states = new Map((status?.rows[Math.min(position, status.rows.length - 1)] ?? []).map((item) => [item.doc || item.name, item]));
  const lone = docs.length > 1 && docs.some((item, at) => drawn[at] && !item.from.length && !docs.some(({ from }) => from.some((link) => link.at === at)));
  return (
    <>
      <div className="doc-chart" ref={box} role="region" aria-label="Flow เอกสาร" tabIndex={0} data-zoomed={picked !== null}>
        {!docs.length && <p className="chart-empty">กรณีนี้เป็นการตั้งค่า ไม่มีเอกสารที่ส่งต่อกัน</p>}
        {docs.length > 0 && !shown.length && <p className="chart-empty">กดเดินหน้า เอกสารจะขึ้นมาทีละใบ</p>}
        <div className="chart-space" style={{ width: width * zoom, height: height * zoom }}>
          <div className="chart-paper" style={{ transform: `scale(${zoom})` }}>
            <svg width={width} height={height} aria-hidden="true">
              <defs>
                {(["pull", "undo"] as const).map((name) => (
                  <marker key={name} id={`tip-${name}`} className={`tip-${name}`} viewBox="0 0 8 8" refX="7" refY="4" markerUnits="userSpaceOnUse" markerWidth="13" markerHeight="13" orient="auto"><path d="M0,0 L8,4 L0,8 z" /></marker>
                ))}
              </defs>
              {docs.flatMap(({ from, blocked }, child) => from.filter(({ step, until }) => drawn[child] && step <= position && !(until && position >= until)).map(({ at, step, undo }) => {
                const kind = undo || blocked ? "undo" : "pull";
                return <path key={`${at}-${child}`} className="chart-link" data-kind={kind} data-state={step === position ? "now" : "done"} markerEnd={`url(#tip-${kind})`}
                  d={routeOf(cells, at, child).map(([x, y], index) => `${index ? "L" : "M"}${x},${y}`).join(" ")} />;
              }))}
            </svg>
            {docs.map((item, index) => {
              if (!drawn[index]) return null;
              const { doc, name, steps, from, blocked } = item;
              const latest = steps.findLast((step) => step <= position) ?? 0;
              const state = blocked ? undefined : states.get(nameOf(item));
              const sources = from.filter(({ step, until }) => step <= position && !(until && position >= until)).map((link) => nameOf(docs[link.at]));
              const lines = [["เลขที่", doc], ["วันที่", latest ? dates?.[latest - 1] : ""], ["รายการ", latest ? facts[latest - 1] : "มีอยู่ก่อนเริ่มเรื่อง"], ["ต้นทาง", sources.join(", ")]].filter(([, text]) => text);
              const { x, y } = cornerOf(cells[index]);
              const used = usedAt(example, latest, switched);
              return (
                <div key={index} className="chart-spot" style={{ left: x, top: y, width: CARD.width, height: CARD.height }}>
                <button type="button" data-linked={used.length > 0} className="chart-card" data-state={index === now ? "now" : "done"} data-status={state?.status} data-blocked={blocked}
                  onClick={() => onPick(latest)} aria-current={index === now ? "step" : undefined}>
                  <b title={name}>{steps.length > 0 && <i>{steps[0]}</i>}<span>{name}</span></b>
                  <dl>{lines.map(([label, text]) => <div key={label} data-long={label === "รายการ"}><dt>{label}</dt><dd title={text}>{text}</dd></div>)}</dl>
                  {blocked ? <em className="doc-status" data-status="ยกเลิก">บันทึกไม่ได้</em> : state && <StatusPill item={state} />}
                </button>
                <OptionMark items={used} example={example} kind={item.kind} />
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className="chart-legend">
        <span>ดึงหรืออ้างต่อ</span><span data-kind="undo">ยกเลิก หรือบันทึกไม่ได้</span>
        {lone && <em>ใบที่ไม่มีเส้น ไม่ได้อ้างใบอื่น</em>}
        <div className="chart-zoom" role="group" aria-label="ซูม">
          <button type="button" onClick={() => setZoom(zoom / 1.25)} aria-label="ซูมออก">−</button>
          <button type="button" onClick={() => setOwn(null)} aria-pressed={picked === null}>พอดีจอ</button>
          <button type="button" onClick={() => setZoom(zoom * 1.25)} aria-label="ซูมเข้า">+</button>
          <button type="button" className="chart-wide" aria-pressed={wide} onClick={() => onWide(!wide)}>{wide ? "ย่อ" : "ขยายเต็มจอ"}</button>
        </div>
      </div>
    </>
  );
}
