import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import type { RefObject } from "react";
import { MathUtils, Vector3 } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { Flow, Station } from "../../flows/types.ts";
import { outside } from "../../lib/layout.ts";
import { spring } from "../../lib/physics.ts";

export const FOV = 28;
/** มุมมองตั้งต้น มองจากด้านหน้าลงมา เยื้องซ้ายเล็กน้อยให้เห็นด้านข้างของของ */
const VIEW = new Vector3(-0.16, 0.66, 1).normalize();
const STIFFNESS = 3.6;
const UP = new Vector3(0, 1, 0);

/** คำสั่งหมุนฉากจากปุ่มนอกฉาก */
export interface ViewControl { turn: (angle: number) => void; home: () => void }

/** จุดมองและระยะกล้องที่เห็นจุดงานที่เกี่ยวข้องครบ */
function frameFor(stations: Station[], aspect: number, raised: boolean) {
  const zs = stations.map((station) => station.z);
  const left = Math.min(...stations.map((station) => station.x - (outside(station) ? 5 : 3.1)));
  const right = Math.max(...stations.map((station) => station.x + (outside(station) ? 4 : 3.2)));
  const width = right - left + 0.6;
  const depth = Math.max(...zs) - Math.min(...zs);
  const half = Math.tan(MathUtils.degToRad(FOV / 2));
  const height = depth * 0.55 + (raised ? 15 : 9.4);
  return {
    look: [(left + right) / 2, raised ? 5.2 : 2, (Math.max(...zs) + Math.min(...zs)) / 2 + 0.5],
    distance: Math.max(width / (2 * half * aspect), height / (2 * half)),
  };
}

interface RigProps { flow: Flow; position: number; motion: boolean; view: RefObject<ViewControl | null> }

/** กล้องตามจุดงานเองแบบมีน้ำหนัก ผู้ชมลากหมุนหรือซูมได้ตลอด มุมที่หมุนไว้จะคงอยู่เมื่อเปลี่ยนขั้น */
export function CameraRig({ flow, position, motion, view }: RigProps) {
  const { camera, gl, size, invalidate } = useThree();
  const controls = useRef<OrbitControls | null>(null);
  const values = useRef<number[] | null>(null);
  const speeds = useRef([0, 0, 0, 0]);
  const pendingTurn = useRef(0);
  const goingHome = useRef(false);

  const step = flow.steps[position - 1];
  const focus = step?.focus ?? [];
  const onScreen = step?.moves.some((move) => move.to === "screen") ?? false;
  const shown = focus.length ? flow.stations.filter((station) => focus.includes(station.id)) : flow.stations;
  const { look, distance } = frameFor(shown, size.width / size.height, onScreen);

  useEffect(() => {
    const canvas = gl.domElement;
    // จอแคบหน้าเว็บต้องเลื่อนผ่านฉากได้ จึงไม่ให้ล้อเมาส์กลายเป็นซูม
    const passWheel = (event: WheelEvent) => {
      if (matchMedia("(max-width: 1100px)").matches) event.stopImmediatePropagation();
    };
    canvas.addEventListener("wheel", passWheel, { capture: true });
    const orbit = new OrbitControls(camera, canvas);
    canvas.style.touchAction = "pan-y"; // ปัดขึ้นลงเลื่อนหน้า ปัดซ้ายขวาหมุนฉาก
    Object.assign(orbit, {
      enableDamping: true, dampingFactor: 0.08, enablePan: false,
      minPolarAngle: 0.12, maxPolarAngle: 1.5, minDistance: 7, maxDistance: 110,
    });
    const grab = () => { pendingTurn.current = 0; goingHome.current = false; };
    const redraw = () => invalidate();
    orbit.addEventListener("start", grab);
    orbit.addEventListener("change", redraw);
    controls.current = orbit;
    view.current = {
      turn: (angle) => { goingHome.current = false; pendingTurn.current += angle; invalidate(); },
      home: () => { pendingTurn.current = 0; goingHome.current = true; invalidate(); },
    };
    return () => {
      canvas.removeEventListener("wheel", passWheel, { capture: true });
      orbit.dispose();
      controls.current = null;
      view.current = null;
    };
  }, [camera, gl, invalidate, view]);

  useEffect(() => invalidate());
  useFrame((_, delta) => {
    const orbit = controls.current;
    if (!orbit) return;
    const goal = [...look, distance];
    const before = values.current;
    const step = Math.min(delta, 0.1);
    const next = before && motion
      ? before.map((value, axis) => {
        const [place, speed] = spring(value, speeds.current[axis], goal[axis], STIFFNESS, step);
        speeds.current[axis] = speed;
        return place;
      })
      : goal;
    values.current = next;

    const offset = before ? camera.position.clone().sub(orbit.target) : VIEW.clone().multiplyScalar(next[3]);
    if (before) offset.multiplyScalar(next[3] / before[3]);
    const ease = motion ? 1 - Math.exp(-6 * step) : 1;
    offset.applyAxisAngle(UP, pendingTurn.current * ease);
    pendingTurn.current *= 1 - ease;
    if (goingHome.current) {
      const home = VIEW.clone().multiplyScalar(next[3]);
      offset.lerp(home, ease).setLength(MathUtils.lerp(offset.length(), next[3], ease));
      if (offset.distanceTo(home) < 0.01) goingHome.current = false;
    }
    orbit.target.set(next[0], next[1], next[2]);
    camera.position.copy(orbit.target).add(offset);
    orbit.update();
  });
  return null;
}
