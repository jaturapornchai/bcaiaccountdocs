import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { LatheGeometry, SplineCurve, Vector2 } from "three";
import type { Group, Mesh, MeshBasicMaterial, MeshStandardMaterial } from "three";
import type { Station } from "../../flows/types.ts";
import { COUNTER, LECTERN, outside, SAFE, SHELF } from "../../lib/layout.ts";
import { Block, Surface } from "./Block.tsx";
import type { Palette } from "./palette.ts";

interface PartProps { station: Station; palette: Palette }

/** เส้นข้างของตัวหมาก รัศมีกับความสูง จากฐานถึงคอ */
const PAWN = [[0.5, 0], [0.52, 0.08], [0.47, 0.2], [0.37, 0.34], [0.31, 0.8], [0.25, 1.35], [0.21, 1.74]];

/** คนทำงานเป็นตัวหมากไม้กลึง สีตามหน้าที่ */
function Person({ color, palette }: { color: string; palette: Palette }) {
  const body = useMemo(() => new LatheGeometry(new SplineCurve(PAWN.map(([x, y]) => new Vector2(x, y))).getPoints(48), 48), []);
  return (
    <group position={[0, 0, -0.75]}>
      <mesh castShadow receiveShadow geometry={body}><Surface color={color} finish="gloss" /></mesh>
      <mesh castShadow position={[0, 1.78, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.21, 0.055, 16, 40]} />
        <Surface color={palette.brass} finish="metal" />
      </mesh>
      <mesh castShadow position={[0, 2.16, 0]}>
        <sphereGeometry args={[0.38, 36, 28]} />
        <Surface color={palette.ivory} finish="gloss" />
      </mesh>
    </group>
  );
}

function Desk({ station, palette }: PartProps) {
  return (
    <>
      <Person color={station.color} palette={palette} />
      <Block size={[2.9, 0.1, 1.35]} color={palette.wood} position={[0, 1.02, 0.3]} radius={0.04} />
      {[-1.3, 1.3].map((x) => (
        <Block key={x} size={[0.08, 0.98, 1.15]} color={palette.wood} position={[x, 0.49, 0.3]} radius={0.03} />
      ))}
      <Block size={[2.5, 0.5, 0.05]} color={station.color} position={[0, 0.7, 0.8]} radius={0.02} />
      <Block size={[2.5, 0.03, 0.06]} color={palette.brass} finish="metal" position={[0, 0.44, 0.8]} radius={0.012} />
      <group position={[1.02, 1.07, 0.1]} rotation={[0, -0.45, 0]}>
        <Block size={[0.72, 0.48, 0.04]} color={palette.ink} position={[0, 0.42, 0]} radius={0.02} />
        <Block size={[0.64, 0.4, 0.02]} color={station.color} glow={0.5} position={[0, 0.42, 0.024]} radius={0.01} />
        <Block size={[0.06, 0.2, 0.06]} color={palette.metal} finish="metal" position={[0, 0.1, 0]} radius={0.02} />
        <Block size={[0.3, 0.02, 0.2]} color={palette.metal} finish="metal" position={[0, 0.01, 0]} radius={0.008} />
      </group>
    </>
  );
}

function Ledger(props: PartProps) {
  return (
    <>
      <Desk {...props} />
      {["#8c3b4b", "#b98a3c", "#0f665f"].map((color, index) => (
        <Block key={color} size={[0.62, 0.13, 0.46]} color={color} radius={0.03}
          position={[-1.02, 1.14 + index * 0.135, -0.1]} rotation={[0, index * 0.18, 0]} />
      ))}
    </>
  );
}

function Safe({ station, palette }: PartProps) {
  return (
    <>
      <Desk station={station} palette={palette} />
      <group position={[SAFE.x, 0, SAFE.z]}>
        <Block size={[SAFE.width, SAFE.height, SAFE.depth]} color={palette.ink} finish="gloss" position={[0, SAFE.height / 2, 0]} radius={0.08} />
        <Block size={[1, 1.2, 0.05]} color={palette.metal} finish="metal" position={[0, 0.75, 0.53]} radius={0.02} />
        <mesh castShadow position={[0, 0.8, 0.6]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.2, 0.2, 0.08, 36]} />
          <Surface color={palette.brass} finish="metal" />
        </mesh>
        {[0, Math.PI / 2].map((angle) => (
          <Block key={angle} size={[0.5, 0.05, 0.05]} color={palette.brass} finish="metal" radius={0.02}
            position={[0, 0.8, 0.66]} rotation={[0, 0, angle]} />
        ))}
      </group>
    </>
  );
}

function Smoke() {
  const puffs = useRef<Group>(null);
  useFrame(({ clock }) => {
    puffs.current?.children.forEach((puff, index) => {
      const t = (clock.elapsedTime * 0.28 + index / 4) % 1;
      // ควันลอยขึ้น ขยายตัว แล้วจางหาย
      puff.position.set(t * t * 0.9, t * 2, 0);
      puff.scale.setScalar(0.12 + t * 0.34);
      ((puff as Mesh).material as MeshStandardMaterial).opacity = Math.min(1, t * 8) * (1 - t) * 0.45;
    });
  });
  return (
    <group ref={puffs} position={[1.5, 4.55, -0.7]}>
      {[0, 1, 2, 3].map((index) => (
        <mesh key={index}>
          <sphereGeometry args={[1, 20, 14]} />
          <meshStandardMaterial color="#e2e8e5" transparent opacity={0.45} roughness={1} />
        </mesh>
      ))}
    </group>
  );
}

/** โต๊ะข้างอาคาร วางเอกสารและกล่องเงิน */
function Counter({ palette }: { palette: Palette }) {
  const { x, z, width, height, depth } = COUNTER;
  return (
    <>
      <Block size={[width, 0.1, depth]} color={palette.wood} position={[x, height - 0.05, z]} radius={0.04} />
      <Block size={[width - 0.2, height - 0.1, depth - 0.16]} color={palette.wall} position={[x, (height - 0.1) / 2, z]} />
    </>
  );
}

/** หน้าต่างมีกรอบ แสงอุ่นจากข้างใน */
function Window({ x, y, width, height, palette }: { x: number; y: number; width: number; height: number; palette: Palette }) {
  return (
    <group position={[x, y, 1.1]}>
      <Block size={[width + 0.14, height + 0.14, 0.08]} color={palette.ink} radius={0.03} />
      <Block size={[width, height, 0.06]} color={palette.glass} glow={0.55} position={[0, 0, 0.03]} radius={0.02} />
      <Block size={[0.05, height, 0.05]} color={palette.ink} position={[0, 0, 0.05]} radius={0.01} />
    </group>
  );
}

/** ตัวอาคารพร้อมฐานและเส้นทองเหลืองใต้หลังคา */
function Building({ height, palette }: { height: number; palette: Palette }) {
  return (
    <>
      <Block size={[4.8, 0.16, 2.8]} color={palette.metal} finish="matte" position={[0, 0.08, -0.2]} radius={0.05} />
      <Block size={[4.6, height, 2.6]} color={palette.wall} finish="matte" position={[0, height / 2, -0.2]} radius={0.08} />
      <Block size={[4.66, 0.06, 2.66]} color={palette.brass} finish="metal" position={[0, height - 0.12, -0.2]} radius={0.02} />
    </>
  );
}

function Factory({ station, palette }: PartProps) {
  return (
    <>
      <Building height={2.3} palette={palette} />
      {[-1.53, 0, 1.53].map((x) => (
        <mesh key={x} castShadow position={[x, 2.62, -0.2]} rotation={[Math.PI / 2, Math.PI / 6, 0]}>
          <cylinderGeometry args={[0.88, 0.88, 2.6, 3]} />
          <meshStandardMaterial color={station.color} roughness={0.55} flatShading />
        </mesh>
      ))}
      <Block size={[0.46, 2.6, 0.46]} color={palette.ink} position={[1.5, 3.2, -0.7]} radius={0.08} />
      <Block size={[0.54, 0.1, 0.54]} color={palette.brass} finish="metal" position={[1.5, 4.4, -0.7]} radius={0.03} />
      <Smoke />
      <Block size={[1.7, 1.7, 0.1]} color={palette.ink} position={[0, 0.86, 1.1]} />
      {[0.4, 0.8, 1.2].map((y) => (
        <Block key={y} size={[1.55, 0.04, 0.04]} color={palette.metal} finish="metal" position={[0, y, 1.17]} radius={0.01} />
      ))}
      {[-1.6, 1.6].map((x) => <Window key={x} x={x} y={1.4} width={0.8} height={0.6} palette={palette} />)}
      <Counter palette={palette} />
    </>
  );
}

function Warehouse({ station, palette }: PartProps) {
  return (
    <>
      <Block size={[4.7, 3.1, 0.12]} color={palette.wall} finish="matte" position={[0, 1.55, -0.95]} />
      <Block size={[5, 0.22, 0.4]} color={station.color} finish="gloss" position={[0, 3.2, -0.95]} radius={0.08} />
      <Block size={[4.72, 0.05, 0.16]} color={palette.brass} finish="metal" position={[0, 3.05, -0.93]} radius={0.02} />
      {SHELF.rows.map(({ top, z }) => (
        <group key={z} position={[0, 0, z]}>
          <Block size={[SHELF.width, 0.1, SHELF.depth]} color={palette.wood} position={[0, top - 0.05, 0]} radius={0.03} />
          {[-1.95, 0, 1.95].map((x) => (
            <Block key={x} size={[0.07, top - 0.1, 0.7]} color={palette.ink} position={[x, (top - 0.1) / 2, 0]} radius={0.02} />
          ))}
        </group>
      ))}
      <Block size={[LECTERN.width, 0.08, LECTERN.depth]} color={palette.wood} position={[0, LECTERN.height - 0.04, LECTERN.z]} radius={0.03} />
      <Block size={[LECTERN.width - 0.3, LECTERN.height - 0.08, LECTERN.depth - 0.25]} color={station.color}
        position={[0, (LECTERN.height - 0.08) / 2, LECTERN.z]} />
    </>
  );
}

/** ร้านของลูกค้า: กันสาดลายทาง ประตู ตู้โชว์ และโต๊ะวางเอกสารด้านข้าง */
function Shop({ station, palette }: PartProps) {
  return (
    <>
      <Building height={3} palette={palette} />
      <Block size={[4.9, 0.26, 2.9]} color={station.color} finish="gloss" position={[0, 3.1, -0.2]} radius={0.1} />
      {Array.from({ length: 8 }, (_, index) => (
        <Block key={index} size={[0.6, 0.08, 1]} color={index % 2 ? palette.ivory : station.color} radius={0.03}
          position={[-2.1 + index * 0.6, 2.42, 1.5]} rotation={[0.42, 0, 0]} />
      ))}
      <Block size={[1.15, 1.9, 0.1]} color={palette.ink} finish="gloss" position={[0, 0.96, 1.1]} />
      <Block size={[0.07, 0.36, 0.08]} color={palette.brass} finish="metal" position={[0.4, 0.95, 1.18]} radius={0.03} />
      {[-1.5, 1.5].map((x) => <Window key={x} x={x} y={1.25} width={1.3} height={1.05} palette={palette} />)}
      <Counter palette={palette} />
    </>
  );
}

const PARTS = { desk: Desk, ledger: Ledger, safe: Safe, factory: Factory, shop: Shop, warehouse: Warehouse };

function ActiveRing({ color, active }: { color: string; active: boolean }) {
  const ring = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    if (!ring.current) return;
    const wave = 0.5 + Math.sin(clock.elapsedTime * 3) * 0.5;
    (ring.current.material as MeshBasicMaterial).opacity = active ? 0.4 + wave * 0.4 : 0;
    ring.current.scale.setScalar(1 + wave * 0.02);
  });
  return (
    <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
      <ringGeometry args={[2.6, 2.7, 96]} />
      <meshBasicMaterial color={color} transparent opacity={0} depthWrite={false} />
    </mesh>
  );
}

export function StationView({ station, palette, active }: PartProps & { active: boolean }) {
  const Part = PARTS[station.kind];
  return (
    <group position={[station.x, 0, station.z]}>
      {!outside(station) && <ActiveRing color={station.color} active={active} />}
      <Part station={station} palette={palette} />
    </group>
  );
}
