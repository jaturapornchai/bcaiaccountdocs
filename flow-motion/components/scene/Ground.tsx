import { useEffect, useMemo } from "react";
import { ExtrudeGeometry, Path, Shape, ShapeGeometry } from "three";
import type { Station } from "../../flows/types.ts";
import { outside, TRUCK } from "../../lib/layout.ts";
import { Block, Surface } from "./Block.tsx";
import type { Palette } from "./palette.ts";
import { FLOOR_TEXT_RATIO, floorTextTexture, softShadowTexture } from "./textures.ts";

const THICK = { body: 0.3, bevel: 0.06 };
const BOTTOM = -(THICK.body + THICK.bevel * 2);
/** ขอบหลังและขอบหน้าของพื้น เว้นช่องว่างให้เห็นว่าคนนอกอยู่คนละที่กับกิจการ */
const HOME = { back: -3.5, front: 5.9 };
const AWAY = { back: -11.6, front: -5, left: -5.2, right: 4.4 };
const ROAD = { back: -7.6, front: 4.9, half: 1 };
const NAME = { height: 0.7, width: 0.7 * FLOOR_TEXT_RATIO, gap: 0.2 };

interface Area { left: number; right: number; back: number; front: number }

/** กรอบสี่เหลี่ยมมุมมนเมื่อมองจากด้านบน inset = ระยะร่นเข้าจากขอบ */
function outline<T extends Path>(path: T, { left, right, back, front }: Area, inset: number, corner: number): T {
  const [x0, x1, y0, y1] = [left + inset, right - inset, -front + inset, -back - inset];
  path.moveTo(x0 + corner, y0);
  path.lineTo(x1 - corner, y0).absarc(x1 - corner, y0 + corner, corner, -Math.PI / 2, 0);
  path.lineTo(x1, y1 - corner).absarc(x1 - corner, y1 - corner, corner, 0, Math.PI / 2);
  path.lineTo(x0 + corner, y1).absarc(x0 + corner, y1 - corner, corner, Math.PI / 2, Math.PI);
  path.lineTo(x0, y0 + corner).absarc(x0 + corner, y0 + corner, corner, Math.PI, Math.PI * 1.5);
  return path;
}

/** แท่นพื้นหนึ่งแผ่น ขอบลบมุม มีเส้นฝังรอบแผ่น และชื่อเขตบนพื้น at = กึ่งกลางชื่อ */
function Plate({ area, at, color, line, name, text }: {
  area: Area; at: [number, number]; color: string; line: string; name: string; text: string;
}) {
  const { left, right, back, front } = area;
  const [body, inlay] = useMemo(() => {
    const box = { left, right, back, front };
    const frame = outline(new Shape(), box, 0.3, 0.75);
    frame.holes.push(outline(new Path(), box, 0.36, 0.69));
    return [
      new ExtrudeGeometry(outline(new Shape(), box, THICK.bevel, 1), {
        depth: THICK.body, bevelEnabled: true, bevelSize: THICK.bevel, bevelThickness: THICK.bevel, bevelSegments: 4, curveSegments: 20,
      }),
      new ShapeGeometry(frame, 20),
    ];
  }, [left, right, back, front]);
  const title = useMemo(() => floorTextTexture(name, text), [name, text]);
  useEffect(() => () => title.dispose(), [title]);
  return (
    <>
      <mesh receiveShadow castShadow geometry={body} rotation={[-Math.PI / 2, 0, 0]} position={[0, -THICK.body - THICK.bevel, 0]}>
        <Surface color={color} finish="matte" />
      </mesh>
      <mesh receiveShadow geometry={inlay} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]}>
        <Surface color={line} finish="metal" />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[at[0], 0.012, at[1]]}>
        <planeGeometry args={[NAME.width, NAME.height]} />
        <meshBasicMaterial map={title} transparent depthWrite={false} />
      </mesh>
    </>
  );
}

function Road({ x, palette }: { x: number; palette: Palette }) {
  const length = ROAD.front - ROAD.back;
  const dashes = Math.floor(length / 1.25);
  return (
    <group position={[x, 0, 0]}>
      <Block size={[ROAD.half * 2, 0.09, length]} color={palette.road} finish="matte" radius={0.03}
        position={[0, TRUCK.road - 0.045, (ROAD.back + ROAD.front) / 2]} />
      {Array.from({ length: dashes }, (_, index) => (
        <Block key={index} size={[0.09, 0.01, 0.6]} color={palette.line} radius={0.004} castShadow={false}
          position={[0, TRUCK.road, ROAD.back + 0.9 + index * 1.25]} />
      ))}
    </group>
  );
}

/** เงานุ่มใต้ฐานของแต่ละจุดงาน ให้ของดูวางอยู่บนพื้นจริง */
function SoftShadows({ stations, palette }: { stations: Station[]; palette: Palette }) {
  const shade = useMemo(softShadowTexture, []);
  useEffect(() => () => shade.dispose(), [shade]);
  return stations.map((station) => {
    const [width, depth] = station.kind === "desk" || station.kind === "ledger" || station.kind === "safe" ? [5, 4] : [7.4, 5.4];
    return (
      <mesh key={station.id} rotation={[-Math.PI / 2, 0, 0]} position={[station.x, 0.008, station.z - 0.1]}>
        <planeGeometry args={[width, depth]} />
        <meshBasicMaterial map={shade} transparent opacity={palette.shadow * 1.6} depthWrite={false} />
      </mesh>
    );
  });
}

/** พื้นสองแท่นแยกกัน: ในกิจการอยู่ด้านหน้า คนนอกกิจการอยู่ด้านหลัง มีถนนเชื่อมเฉพาะทางที่รถวิ่งจริง */
export function Ground({ palette, stations }: { palette: Palette; stations: Station[] }) {
  const xs = stations.map(({ x }) => x);
  const guests = stations.filter(outside);
  const guestXs = guests.map(({ x }) => x);
  // ชื่อเขตในกิจการอยู่ข้างถนนตรงทางเข้า กล้องซูมใกล้ก็ยังเห็น ทางซ้ายไม่พอให้ไปทางขวา
  const beside = ROAD.half + NAME.gap + NAME.width / 2;
  const first = Math.min(...guestXs) - beside;
  const last = Math.max(...guestXs) + beside;
  const start = Math.min(...xs) - 3.4;
  const onLeft = first - NAME.width / 2 > start + NAME.gap;
  const home = { ...HOME, left: start, right: Math.max(Math.max(...xs) + 4, onLeft ? 0 : last + NAME.width / 2 + NAME.gap) };
  // หน่วยงานในกิจการที่อยู่อีกอาคาร เช่น ฝ่ายผลิต อยู่คนละแท่นกับคนนอก
  const plates = [guests.filter(({ inside }) => !inside), guests.filter(({ inside }) => inside)].filter((group) => group.length > 0)
    .map((group) => ({
      name: group[0].inside ? "ในกิจการ" : "นอกกิจการ", inside: group[0].inside,
      area: { ...AWAY, left: Math.min(...group.map(({ x }) => x)) + AWAY.left, right: Math.max(...group.map(({ x }) => x)) + AWAY.right },
    }));
  return (
    <>
      <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0, BOTTOM, 0]}>
        <planeGeometry args={[160, 120]} />
        <shadowMaterial transparent opacity={palette.shadow} />
      </mesh>
      <Plate area={home} at={[onLeft ? first : last, HOME.back + 0.95]} color={palette.plate} line={palette.brass}
        name="ในกิจการ" text={palette.floorText} />
      {plates.map(({ name, inside, area }) => (
        <Plate key={name} area={area} at={[area.left + 0.6 + NAME.width / 2, AWAY.front - 0.85]} color={inside ? palette.plate : palette.outer}
          line={inside ? palette.brass : palette.metal} name={name} text={palette.floorText} />
      ))}
      {guests.filter(({ noRoad }) => !noRoad).map(({ id, x }) => <Road key={id} x={x} palette={palette} />)}
      <SoftShadows stations={stations} palette={palette} />
    </>
  );
}
