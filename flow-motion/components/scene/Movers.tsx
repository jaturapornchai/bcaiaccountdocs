import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import type { RefObject } from "react";
import { Object3D } from "three";
import type { Group, InstancedMesh, Mesh, MeshBasicMaterial } from "three";
import type { Flow, PropDef } from "../../flows/types.ts";
import { BOX, COIN, PAPER, TRUCK } from "../../lib/layout.ts";
import {
  activePath, cardLight, coinPose, goodsBoxes, goodsPose, goodsScale, paperPose, SCREEN, screenLift, SEAL, sinceStamp,
  stampPose, truckPose, truckStations,
} from "../../lib/motion.ts";
import type { Pose } from "../../lib/motion.ts";
import { Block, Surface } from "./Block.tsx";
import type { Palette } from "./palette.ts";
import { paperTexture, stampTexture } from "./textures.ts";

interface MoverProps { flow: Flow; position: number; clock: RefObject<number>; palette: Palette }

const COINS = COIN.count;
const DOTS = 30;
const WHEELS = [-0.72, 0.72].flatMap((x) => [-0.95, 1.35].map((z) => [x, z] as const));
const dummy = new Object3D();

function place(target: Object3D | null, pose: Pose | null) {
  if (!target) return;
  target.visible = pose !== null;
  if (!pose) return;
  target.position.set(...pose.position);
  target.rotation.set(...pose.rotation);
}

function usePaperFace(prop: PropDef) {
  const face = useMemo(() => paperTexture(prop.title, prop.code, prop.color), [prop]);
  useEffect(() => () => { face.dispose(); }, [face]);
  return face;
}

function Paper({ flow, prop, position, clock }: MoverProps & { prop: PropDef }) {
  const paper = useRef<Group>(null);
  const seal = useRef<Mesh>(null);
  const face = usePaperFace(prop);
  const mark = useMemo(() => stampTexture(), []);
  useEffect(() => () => { mark.dispose(); }, [mark]);

  useFrame(() => {
    place(paper.current, paperPose(flow, prop, position, clock.current));
    if (seal.current) seal.current.visible = sinceStamp(flow, prop.id, position, clock.current) >= 0;
  });
  return (
    <group ref={paper} visible={false}>
      <Block size={[PAPER.width, PAPER.height, 0.04]} color="#ffffff" radius={0.015} />
      <mesh position={[0, 0, 0.022]}>
        <planeGeometry args={[PAPER.width - 0.04, PAPER.height - 0.04]} />
        <meshBasicMaterial map={face} toneMapped={false} />
      </mesh>
      <mesh ref={seal} position={[SEAL[0], SEAL[1], 0.028]} visible={false}>
        <planeGeometry args={[0.72, 0.72]} />
        <meshBasicMaterial map={mark} transparent toneMapped={false} />
      </mesh>
    </group>
  );
}

/** ตรายาง จุดอ้างอิงอยู่ที่หน้าสัมผัสด้านล่าง */
function StampTool({ flow, position, clock, palette }: MoverProps) {
  const tool = useRef<Group>(null);
  useFrame(() => place(tool.current, stampPose(flow, position, clock.current)));
  return (
    <group ref={tool} visible={false}>
      <mesh castShadow position={[0, 0.06, 0]}>
        <cylinderGeometry args={[0.34, 0.36, 0.12, 28]} />
        <Surface color={palette.brass} finish="metal" />
      </mesh>
      <mesh castShadow position={[0, 0.3, 0]}>
        <cylinderGeometry args={[0.09, 0.13, 0.38, 18]} />
        <Surface color="#5d3a22" finish="gloss" />
      </mesh>
      <mesh castShadow position={[0, 0.52, 0]}>
        <sphereGeometry args={[0.16, 20, 14]} />
        <Surface color="#5d3a22" finish="gloss" />
      </mesh>
    </group>
  );
}

function Trail({ flow, prop, position, clock }: MoverProps & { prop: PropDef }) {
  const dots = useRef<InstancedMesh>(null);
  useFrame(() => {
    const mesh = dots.current;
    if (!mesh) return;
    const path = activePath(flow, prop, position, clock.current);
    mesh.visible = path !== null;
    if (!path) return;
    for (let index = 0; index < DOTS; index += 1) {
      const u = index / (DOTS - 1);
      dummy.position.set(...path.at(u));
      dummy.scale.setScalar((u <= path.progress ? 1 : 0.4) * path.fade);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={dots} args={[undefined, undefined, DOTS]} frustumCulled={false} visible={false}>
      <sphereGeometry args={[0.05, 14, 10]} />
      <meshBasicMaterial color={prop.color} toneMapped={false} />
    </instancedMesh>
  );
}

/** รถกระบะพื้นเรียบ ล้อหมุนตามระยะ ตัวถังโยกตามแรงเร่งและเบรก */
function Truck({ id, flow, position, clock, palette }: MoverProps & { id: string }) {
  const truck = useRef<Group>(null);
  const body = useRef<Group>(null);
  const wheels = useRef<Group>(null);
  useFrame(() => {
    const pose = truckPose(flow, id, position, clock.current);
    truck.current?.position.set(...pose.position);
    truck.current?.rotation.set(0, pose.facing === 1 ? 0 : Math.PI, 0);
    body.current?.rotation.set(pose.pitch, 0, 0);
    wheels.current?.children.forEach((wheel) => { wheel.rotation.x = pose.wheel; });
  });
  return (
    <group ref={truck}>
      <group ref={body} position={[0, TRUCK.wheel, 0]}>
        <group position={[0, -TRUCK.wheel, 0]}>
          <Block size={[1.45, 0.12, 2.5]} color={palette.wood} position={[0, TRUCK.bed - 0.06, -0.25]} radius={0.03} />
          <Block size={[1.49, 0.08, 2.54]} color={palette.brass} finish="metal" position={[0, TRUCK.bed - 0.15, -0.25]} radius={0.03} />
          <Block size={[1.4, 1.15, 0.9]} color="#14655c" finish="gloss" position={[0, 1.1, 1.48]} radius={0.18} />
          <Block size={[1.2, 0.45, 0.06]} color="#1b2b2d" finish="gloss" position={[0, 1.32, 1.92]} />
          <Block size={[1.3, 0.1, 0.1]} color={palette.metal} finish="metal" position={[0, 0.56, 1.92]} radius={0.04} />
          {[-0.45, 0.45].map((x) => (
            <Block key={x} size={[0.24, 0.12, 0.05]} color={palette.glass} glow={0.7} position={[x, 0.78, 1.93]} radius={0.02} />
          ))}
        </group>
      </group>
      <group ref={wheels}>
        {WHEELS.map(([x, z]) => (
          <group key={`${x}${z}`} position={[x, TRUCK.wheel, z]}>
            <mesh castShadow rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[TRUCK.wheel, TRUCK.wheel, 0.22, 24]} />
              <Surface color="#1a2322" finish="matte" />
            </mesh>
            <Block size={[0.25, 0.5, 0.11]} color={palette.metal} finish="metal" radius={0.02} />
            <Block size={[0.25, 0.11, 0.5]} color={palette.metal} finish="metal" radius={0.02} />
          </group>
        ))}
      </group>
    </group>
  );
}

function Parcel({ index, flow, position, clock }: MoverProps & { index: number }) {
  const parcel = useRef<Group>(null);
  useFrame(() => {
    if (!parcel.current) return;
    const scale = goodsScale(flow, goodsBoxes(flow)[index].goods, position, clock.current);
    place(parcel.current, scale ? goodsPose(flow, index, position, clock.current) : null);
    parcel.current.scale.setScalar(scale || 1);
  });
  return (
    <group ref={parcel}>
      <Block size={[BOX.width, BOX.height, BOX.width]} color="#c39460" finish="matte" radius={0.03} />
      <Block size={[0.13, BOX.height + 0.01, BOX.width + 0.01]} color="#ead6b1" radius={0.01} />
    </group>
  );
}

function Coins({ flow, position, clock }: MoverProps) {
  const coins = useRef<Group>(null);
  useFrame(() => {
    coins.current?.children.forEach((coin, index) => place(coin, coinPose(flow, index, COINS, position, clock.current)));
  });
  return (
    <group ref={coins}>
      {Array.from({ length: COINS }, (_, index) => (
        <mesh key={index} castShadow visible={false}>
          <cylinderGeometry args={[COIN.radius, COIN.radius, COIN.thickness, 40]} />
          <Surface color="#eab54a" finish="metal" glow={0.18} />
        </mesh>
      ))}
    </group>
  );
}

/** จอกว้างเกินนี้จะย่อลง ให้เห็นครบทุกใบในมุมกล้องเดิม */
const SCREEN_WIDTH = 25;
const CARD = { spacing: 4.1, width: 2.24, height: 2.94 };

function Card({ prop, x }: { prop: PropDef; x: number }) {
  const face = usePaperFace(prop);
  return (
    <mesh position={[x, 0, 0.1]} name={prop.id}>
      <planeGeometry args={[CARD.width, CARD.height]} />
      <meshBasicMaterial map={face} transparent opacity={0} toneMapped={false} />
    </mesh>
  );
}

/** จอแขวนด้วยสายสลิง ลงมาตอนตรวจความเชื่อมโยง แล้วฉายเอกสารทีละใบพร้อมเส้นเชื่อม */
function FlowScreen({ flow, position, clock, palette }: MoverProps) {
  const screen = useRef<Group>(null);
  const cards = useRef<Group>(null);
  const links = useRef<Group>(null);
  const papers = useMemo(() => flow.props.filter((prop) => prop.kind === "paper"), [flow]);
  const width = papers.length * CARD.spacing + 0.5;
  const left = -((papers.length - 1) / 2) * CARD.spacing;

  useFrame(() => {
    const lift = screenLift(flow, position, clock.current);
    screen.current?.position.set(0, 12.4 + lift, 1.4);
    // จอที่ยังไม่ลงมาอยู่นอกสายตา ถ้าไม่ซ่อนจะเหลือแต่เงาบนพื้น
    if (screen.current) screen.current.visible = lift < SCREEN.drop;
    const light = papers.map((prop) => cardLight(flow, prop.id, position, clock.current));
    cards.current?.children.forEach((card, index) => {
      ((card as Mesh).material as MeshBasicMaterial).opacity = light[index];
    });
    links.current?.children.forEach((link, index) => {
      link.visible = light[index + 1] > 0;
      link.scale.x = Math.max(light[index + 1], 0.001);
    });
  });
  return (
    <group ref={screen} position={[0, 40, 1.4]} scale={Math.min(1, SCREEN_WIDTH / width)}>
      <Block size={[width + 0.12, CARD.height + 0.92, 0.1]} color={palette.brass} finish="metal" radius={0.04} position={[0, 0, -0.04]} />
      <Block size={[width, CARD.height + 0.8, 0.14]} color="#10211d" finish="matte" radius={0.05} />
      {[-1, 1].map((side) => (
        <Block key={side} size={[0.05, 40, 0.05]} color={palette.metal} finish="metal" radius={0.02}
          position={[side * (width / 2 - 0.6), 20 + CARD.height / 2 + 0.4, 0]} />
      ))}
      <group ref={links}>
        {papers.slice(1).map((prop, index) => (
          <mesh key={prop.id} position={[left + (index + 0.5) * CARD.spacing, 0, 0.09]} visible={false}>
            <planeGeometry args={[CARD.spacing - CARD.width, 0.1]} />
            <meshBasicMaterial color={palette.brass} toneMapped={false} />
          </mesh>
        ))}
      </group>
      <group ref={cards}>
        {papers.map((prop, index) => <Card key={prop.id} prop={prop} x={left + index * CARD.spacing} />)}
      </group>
    </group>
  );
}

export function Movers(props: MoverProps) {
  const papers = props.flow.props.filter((prop) => prop.kind === "paper");
  return (
    <>
      {papers.map((prop) => <Paper key={prop.id} prop={prop} {...props} />)}
      {papers.map((prop) => <Trail key={prop.id} prop={prop} {...props} />)}
      <StampTool {...props} />
      {truckStations(props.flow).map(({ id }) => <Truck key={id} id={id} {...props} />)}
      {goodsBoxes(props.flow).map((_, index) => <Parcel key={index} index={index} {...props} />)}
      <Coins {...props} />
      {papers.length > 0 && <FlowScreen {...props} />}
    </>
  );
}
