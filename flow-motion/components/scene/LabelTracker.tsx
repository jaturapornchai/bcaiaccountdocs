import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { RefObject } from "react";
import { MathUtils, Vector3 } from "three";
import type { Flow, Station } from "../../flows/types.ts";
import { clampX, placeTag } from "../../lib/labels.ts";
import type { Frame } from "../../lib/labels.ts";
import { BOX } from "../../lib/layout.ts";
import { goodsPose, goodsScale, SCREEN, screenLift, stepLength } from "../../lib/motion.ts";
import type { Vec3 } from "../../lib/physics.ts";
import { goodsKey, stationKey } from "../SceneLabels.tsx";
import type { LabelMap } from "../SceneLabels.tsx";
import type { ScreenSpots } from "./Scene.tsx";

const ABOVE: Record<Station["kind"], number> = { desk: 3.05, ledger: 3.05, safe: 3.05, factory: 3.9, shop: 3.7, warehouse: 3.6 };
/** คนยืนหลังโต๊ะ ป้ายจึงต้องอยู่เหนือหัวคน ไม่ใช่เหนือกลางโต๊ะ */
const BEHIND: Partial<Record<Station["kind"], number>> = { desk: 0.75, ledger: 0.75, safe: 0.75 };

interface TrackerProps {
  flow: Flow;
  position: number;
  clock: RefObject<number>;
  spots: RefObject<ScreenSpots>;
  labels: RefObject<LabelMap>;
}

/** ป้ายเปลี่ยนที่หลบกันแบบค่อยๆ เลื่อน */
const GLIDE = 9;

/** ให้ป้ายบนหน้าเว็บอยู่ตรงกับของในฉากทุกเฟรม และจดจุดเริ่มลอยของตัวเลข */
export function LabelTracker({ flow, position, clock, spots, labels }: TrackerProps) {
  const point = useRef(new Vector3());
  const offsets = useRef(new Map<string, { x: number; y: number }>());
  useFrame(({ camera, size, frameloop }, delta) => {
    // กล้องเพิ่งขยับในเฟรมนี้ ต้องคิดตำแหน่งใหม่ก่อน ป้ายจึงไม่ตามหลังภาพ
    camera.updateMatrixWorld();
    const project = (spot: Vec3) => {
      const { x, y } = point.current.set(...spot).project(camera);
      return { x: ((x + 1) / 2) * size.width, y: ((1 - y) / 2) * size.height };
    };
    const visible = screenLift(flow, position, clock.current) >= SCREEN.drop;
    const show = (element: HTMLElement, x: number, y: number, exists = true) => {
      element.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      element.style.visibility = visible && exists ? "visible" : "hidden";
    };
    const taken: Frame[] = [];
    for (const { id, x, z, kind } of flow.stations) {
      const at = project([x, 2, z]);
      spots.current[id] = {
        x: MathUtils.clamp(at.x / size.width, 0.05, 0.95),
        y: MathUtils.clamp(at.y / size.height, 0.1, 0.9),
      };
      const element = labels.current.get(stationKey(id));
      if (!element) continue;
      const { offsetWidth: width, offsetHeight: height } = element;
      const top = project([x, ABOVE[kind], z - (BEHIND[kind] ?? 0)]);
      const inside = top.x > 0 && top.x < size.width;
      const frame = { x: inside ? clampX(top.x, width, size.width) : top.x, y: top.y, width, height };
      show(element, frame.x, frame.y);
      taken.push(frame);
    }
    const settled = position === 0 || clock.current >= stepLength(flow.steps[position - 1]);
    let box = 0;
    for (const goods of flow.goods) {
      const [x, y, z] = goodsPose(flow, box, position, clock.current).position;
      box += goods.boxes;
      const key = goodsKey(goods.id);
      const element = labels.current.get(key);
      const exists = goodsScale(flow, goods, position, clock.current) === 1;
      if (!element || !exists) offsets.current.delete(key);
      if (!element) continue;
      element.dataset.after = String(settled);
      const anchor = project([x, y + BOX.height / 2, z]);
      if (!exists) {
        show(element, anchor.x, anchor.y, false);
        continue;
      }
      const frame = placeTag(anchor, { width: element.offsetWidth, height: element.offsetHeight }, size.width, taken);
      taken.push(frame);
      const goal = { x: frame.x - anchor.x, y: frame.y - anchor.y };
      const last = frameloop === "always" ? offsets.current.get(key) : undefined;
      const offset = last ? { x: MathUtils.damp(last.x, goal.x, GLIDE, delta), y: MathUtils.damp(last.y, goal.y, GLIDE, delta) } : goal;
      offsets.current.set(key, offset);
      show(element, anchor.x + offset.x, anchor.y + offset.y);
      // เส้นชี้จากป้ายลงไปหากล่องของตัวเอง
      element.style.setProperty("--reach", `${Math.hypot(offset.x, offset.y).toFixed(1)}px`);
      element.style.setProperty("--tilt", `${Math.atan2(offset.x, -offset.y).toFixed(3)}rad`);
    }
  });
  return null;
}
