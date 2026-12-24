import { useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";
import type { Flow } from "../flows/types.ts";
import { tileChange } from "../lib/results.ts";
import { FLIGHT_MS } from "../lib/reveal.ts";
import type { Reveal } from "../lib/reveal.ts";
import { showChange } from "./ResultPanel.tsx";
import type { ScreenSpots } from "./scene/Scene.tsx";

interface FlightProps { flow: Flow; reveal: Reveal; spots: RefObject<ScreenSpots> }

const middle = (box: DOMRect) => [box.left + box.width / 2, box.top + box.height / 2];

/** ป้ายตัวเลขลอยจากบรรทัดคำนวณ (หรือจุดงานในฉาก) ไปหาช่องยอดที่กำลังเปลี่ยน ให้สายตาตามไปถึงผลลัพธ์ */
export function ValueFlight({ flow, reveal: { position, cue }, spots }: FlightProps) {
  const pill = useRef<HTMLSpanElement>(null);
  const index = cue?.kind === "tile" ? cue.index : -1;
  const tile = flow.tiles[index];

  useLayoutEffect(() => {
    const element = pill.current;
    const board = element?.parentElement;
    const scene = board?.querySelector(".scene")?.getBoundingClientRect();
    const target = board?.querySelector(`[data-tile="${index}"] .tile-value`)?.getBoundingClientRect();
    if (!element || !board || !scene || !target || !tile) return;
    const origin = board.getBoundingClientRect();
    const spot = spots.current[tile.from] ?? { x: 0.5, y: 0.5 };
    const line = flow.steps[position - 1].calc?.findIndex((item) => item.tile === tile.label) ?? -1;
    const result = board.querySelector(`[data-calc="${line}"] b`)?.getBoundingClientRect();
    const inBoard = ([x, y]: number[]) => [x - origin.left, y - origin.top];
    const from = inBoard(result ? middle(result) : [scene.left + scene.width * spot.x, scene.top + scene.height * spot.y]);
    const to = inBoard(middle(target));
    const at = (x: number, y: number, scale: number) => `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${scale})`;
    const flight = element.animate([
      { transform: at(from[0], from[1], 0.5), opacity: 0 },
      { transform: at(from[0], from[1] - 26, 1.25), opacity: 1, offset: 0.3 },
      { transform: at(to[0], to[1], 0.8), opacity: 1, offset: 0.92 },
      { transform: at(to[0], to[1], 0.7), opacity: 0 },
    ], { duration: FLIGHT_MS + 150, easing: "cubic-bezier(.45, 0, .3, 1)" });
    return () => flight.cancel();
  }, [flow, position, index, tile, spots]);

  return (
    <span className="flight" ref={pill} aria-hidden="true">
      {tile && `${showChange(tile, tileChange(flow, tile, position))} ${tile.unit}`}
    </span>
  );
}
