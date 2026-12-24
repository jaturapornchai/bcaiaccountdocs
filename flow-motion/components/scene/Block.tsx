import type { ThreeElements } from "@react-three/fiber";
import { useMemo } from "react";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const FINISHES = {
  matte: { roughness: 0.85, metalness: 0 },
  satin: { roughness: 0.48, metalness: 0 },
  metal: { roughness: 0.3, metalness: 0.8 },
};
export type Finish = keyof typeof FINISHES | "gloss";
export interface SurfaceProps { color: string; finish?: Finish; glow?: number }

/** ผิววัสดุของทุกชิ้นในฉาก gloss คือสีเคลือบเงาแบบรถและตัวหมาก */
export function Surface({ color, finish = "satin", glow = 0 }: SurfaceProps) {
  const light = { color, emissive: color, emissiveIntensity: glow };
  if (finish === "gloss") return <meshPhysicalMaterial {...light} roughness={0.42} clearcoat={0.8} clearcoatRoughness={0.22} />;
  return <meshStandardMaterial {...light} {...FINISHES[finish]} />;
}

type BlockProps = Omit<ThreeElements["mesh"], "args"> & SurfaceProps & { size: [number, number, number]; radius?: number };

/** กล่องมุมมน ชิ้นส่วนพื้นฐานของทุกอย่างในฉาก */
export function Block({ size, color, finish, glow, radius = 0.06, ...mesh }: BlockProps) {
  const [w, h, d] = size;
  const geometry = useMemo(() => new RoundedBoxGeometry(w, h, d, 3, radius), [w, h, d, radius]);
  return (
    <mesh castShadow receiveShadow geometry={geometry} {...mesh}>
      <Surface color={color} finish={finish} glow={glow} />
    </mesh>
  );
}
