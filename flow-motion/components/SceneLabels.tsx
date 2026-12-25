import { useCallback } from "react";
import type { RefObject } from "react";
import type { Flow, Station } from "../flows/types.ts";
import { outside } from "../lib/layout.ts";
import { goodsTag } from "../lib/motion.ts";
import { ROLES } from "../lib/narration.ts";

/** ป้ายทุกใบในภาพ ตัวติดตามในฉากเลื่อนตำแหน่งให้ตรงกับของจริงทุกเฟรม */
export type LabelMap = Map<string, HTMLElement>;
export const stationKey = (id: string) => `station-${id}`;
export const goodsKey = (id: string) => `goods-${id}`;

interface LabelsProps {
  flow: Flow;
  position: number;
  labels: RefObject<LabelMap>;
  onPick: (station: Station) => void;
}

function useAnchor(labels: LabelsProps["labels"]) {
  return useCallback((key: string) => (element: HTMLElement | null) => {
    if (!element) return undefined;
    const map = labels.current;
    map.set(key, element);
    return () => { map.delete(key); };
  }, [labels]);
}

/** ชื่อจุดงานและป้ายกล่องเป็นตัวหนังสือของหน้าเว็บ จึงคมและขนาดเท่าเดิมทุกระยะกล้อง */
export function SceneLabels({ flow, position, labels, onPick }: LabelsProps) {
  const anchor = useAnchor(labels);
  const focus = flow.steps[position - 1]?.focus ?? [];
  return (
    <div className="labels">
      {flow.stations.map((station) => (
        <button key={station.id} ref={anchor(stationKey(station.id))} type="button" className="spot" title={station.role ?? ROLES[station.id]}
          data-active={focus.includes(station.id)} data-outsider={outside(station) && !station.inside}
          style={{ "--spot": station.color } as React.CSSProperties} onClick={() => onPick(station)}>
          {station.name}
        </button>
      ))}
      {flow.goods.map((goods, index) => {
        const after = goodsTag(flow, goods, position);
        if (!after) return null;
        const before = goodsTag(flow, goods, Math.max(position - 1, 0));
        return (
          <div key={goods.id} ref={anchor(goodsKey(goods.id))} className="tag" style={{ zIndex: flow.goods.length - index + 1 }}>
            <b>{after[0]}</b>
            <span className="tag-before">{before?.[1]}</span>
            <span className="tag-after">{after[1]}</span>
          </div>
        );
      })}
    </div>
  );
}
