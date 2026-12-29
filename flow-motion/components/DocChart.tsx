import { useEffect, useMemo, useRef, useState } from "react";
import type { Flow } from "../flows/types.ts";
import { CHART, chartOf } from "../lib/chart.ts";
import type { DocStatus } from "../lib/chart.ts";
import { StatusPill } from "./DocStates.tsx";

interface Props { flow: Flow; position: number; docs?: string[]; status?: DocStatus; onPick: (position: number) => void }

const KIND = { paper: "เอกสาร", goods: "สินค้า", money: "เงิน" } as const;
/** ข้ามหลายคอลัมน์ในแถวเดียวกัน โค้งขึ้นเหนือกล่องที่คั่นอยู่ */
const over = (x1: number, x2: number, top: number) => `M${x1},${top} C${x1 + 30},${top - 16} ${x2 - 30},${top - 16} ${x2},${top}`;
const bend = (x1: number, y1: number, x2: number, y2: number) => {
  const pull = Math.max(24, Math.min(70, (x2 - x1) / 2));
  return `M${x1},${y1} C${x1 + pull},${y1} ${x2 - pull},${y2} ${x2},${y2}`;
};

/** ผังเอกสาร: แถวคือจุดงาน คอลัมน์คือขั้น กล่องคือเอกสาร เส้นบอกว่าเอกสารไปไหนและใบไหนดึงใบไหน */
export function DocChart({ flow, position, docs, status, onPick }: Props) {
  const chart = useMemo(() => chartOf(flow, docs, status), [flow, docs, status]);
  const box = useRef<HTMLDivElement>(null);
  const { column, card, head, gutter } = CHART;
  // แถวสูงพอดีกับที่ว่าง จะได้เห็นทุกจุดงานโดยไม่ต้องเลื่อนลง
  const [lane, setLane] = useState(CHART.lane);
  useEffect(() => {
    const view = box.current;
    if (!view) return;
    const fit = () => setLane(Math.min(110, Math.max(card.height + 5, Math.floor((view.clientHeight - 1) / chart.lanes.length))));
    const watch = new ResizeObserver(fit);
    watch.observe(view);
    return () => watch.disconnect();
  }, [chart, card.height]);
  const x = (step: number) => head + step * column + card.width / 2 + gutter;
  const y = (row: number) => row * lane + lane / 2;
  const [width, height] = [head + chart.steps.length * column + gutter, chart.lanes.length * lane];
  useEffect(() => {
    const view = box.current;
    if (!view) return;
    const center = head + (Math.max(position, 1) - 1) * column + card.width / 2 + gutter;
    view.scrollTo({ left: center - (view.clientWidth + head) / 2, behavior: "smooth" });
  }, [position, flow, card.width, column, gutter, head]);
  const seen = (step: number) => (step + 1 < position ? "done" : step + 1 === position ? "now" : "next");
  const states = new Map((status?.rows[Math.min(position, status.rows.length - 1)] ?? []).map((item) => [item.doc || item.name, item]));
  return (
    <div className="doc-chart" ref={box} role="region" aria-label="ผังเอกสาร" tabIndex={0}>
      <div className="chart-space" style={{ width, height }}>
        {chart.lanes.map((station, row) => (
          <div key={station.id} className="chart-lane" style={{ top: row * lane, height: lane, width }}>
            <b style={{ width: head, borderColor: station.color }}>{station.name}</b>
          </div>
        ))}
        <svg width={width} height={height} aria-hidden="true">
          <defs>
            {(["paper", "goods", "money", "undo"] as const).map((name) => (
              <marker key={name} id={`tip-${name}`} className={`tip-${name}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z" /></marker>
            ))}
          </defs>
          {chart.links.map(({ from, to, kind }, index) => (
            <path key={index} className="chart-link" data-kind={kind} data-state={seen(to.step)} markerEnd={`url(#tip-${kind === "undo" ? "undo" : "paper"})`}
              d={from.row === to.row && to.step - from.step > 1 ? over(x(from.step) + 20, x(to.step) - 20, y(to.row) - card.height / 2 - 1) : bend(x(from.step) + (from.row === chart.steps[from.step].row ? card.width / 2 : 30), y(from.row), x(to.step) - card.width / 2 - 2, y(to.row))} />
          ))}
          {chart.steps.flatMap(({ trips }, step) => trips.map(({ kind, from, to }, index) => {
            const side = x(step) + { paper: 0, goods: 46, money: -46 }[kind];
            const [start, end] = [y(from), y(to)];
            const way = Math.sign(end - start);
            return <path key={`${step}-${index}`} className="chart-trip" data-kind={kind} data-state={seen(step)} markerEnd={`url(#tip-${kind})`}
              d={`M${side},${start + way * (from === chart.steps[step].row ? card.height / 2 : 12)} L${side},${end - way * 13}`} />;
          }))}
        </svg>
        {chart.steps.flatMap(({ trips, row }, step) => trips.filter(({ to }) => to !== row).map(({ kind, to, tag }, index) => (
          <span key={`${step}-${index}`} className="chart-stop" data-kind={kind} data-state={seen(step)}
            style={{ left: x(step) + { paper: 0, goods: 46, money: -46 }[kind], top: y(to) }}>{tag ?? KIND[kind]}</span>
        )))}
        {chart.steps.map(({ title, doc, row, made }, step) => {
          const item = states.get(made ?? doc);
          return (
            <button key={step} type="button" className="chart-card" data-state={seen(step)} data-status={item?.status} onClick={() => onPick(step + 1)}
              aria-current={step + 1 === position ? "step" : undefined}
              style={{ left: x(step) - card.width / 2, top: y(row) - card.height / 2, width: card.width, height: card.height, borderColor: chart.lanes[row].color }}>
              <span><i>{step + 1}</i>{title}</span>
              {doc && <small>{doc}</small>}
              {item && <StatusPill item={item} />}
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
      <span data-kind="paper">เอกสาร</span><span data-kind="goods">สินค้า</span><span data-kind="money">เงิน</span><span data-kind="undo">ยกเลิก</span>
      <em>กดกล่องเพื่อดูขั้นนั้น</em>
      <button type="button" aria-pressed={wide} onClick={() => onWide(!wide)}>{wide ? "ย่อผัง" : "ขยายผังเต็มจอ"}</button>
    </p>
  );
}
