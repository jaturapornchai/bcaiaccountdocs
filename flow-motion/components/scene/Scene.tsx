"use client";

import { Canvas, useThree } from "@react-three/fiber";
import { useEffect } from "react";
import type { RefObject } from "react";
import { NeutralToneMapping, PMREMGenerator } from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { Flow, StationId } from "../../flows/types.ts";
import type { LabelMap } from "../SceneLabels.tsx";
import { CameraRig, FOV } from "./CameraRig.tsx";
import type { ViewControl } from "./CameraRig.tsx";
import { Furniture } from "./Furniture.tsx";
import { Ground } from "./Ground.tsx";
import { LabelTracker } from "./LabelTracker.tsx";
import { Movers } from "./Movers.tsx";
import { PALETTES } from "./palette.ts";
import type { Theme } from "./palette.ts";
import { StationView } from "./Stations.tsx";

/** ตำแหน่งของแต่ละจุดงานบนภาพ เป็นสัดส่วน 0 ถึง 1 ของกรอบฉาก */
export type ScreenSpots = Partial<Record<StationId, { x: number; y: number }>>;

export interface SceneProps {
  flow: Flow;
  /** จำนวนขั้นที่ทำแล้ว 0 = ยังไม่เริ่ม */
  position: number;
  /** วินาทีในขั้นปัจจุบัน Infinity = จบภาพของขั้นแล้ว */
  clock: RefObject<number>;
  motion: boolean;
  theme: Theme;
  spots: RefObject<ScreenSpots>;
  labels: RefObject<LabelMap>;
  view: RefObject<ViewControl | null>;
  /** ฉากพร้อมให้ดูแล้ว */
  onReady: () => void;
}

/** แสงสะท้อนรอบห้องแบบสตูดิโอถ่ายสินค้า ทำให้โลหะและสีเคลือบมีประกาย */
function Studio({ strength }: { strength: number }) {
  const { gl, scene, invalidate } = useThree();
  useEffect(() => {
    const maker = new PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const target = maker.fromScene(room, 0.04);
    room.dispose();
    maker.dispose();
    scene.environment = target.texture;
    return () => {
      scene.environment = null;
      target.dispose();
    };
  }, [gl, scene]);
  useEffect(() => {
    scene.environmentIntensity = strength;
    invalidate();
  }, [invalidate, scene, strength]);
  return null;
}

export default function Scene({ flow, position, clock, motion, theme, spots, labels, view, onReady }: SceneProps) {
  const palette = PALETTES[theme];
  const focus = flow.steps[position - 1]?.focus ?? [];
  return (
    <Canvas shadows="percentage" dpr={[1, 2]} frameloop={motion ? "always" : "demand"} gl={{ toneMapping: NeutralToneMapping }}
      camera={{ fov: FOV, near: 1, far: 200, position: [0, 18, 32] }} onCreated={onReady}>
      <Studio strength={palette.studio} />
      <directionalLight castShadow intensity={palette.light} color="#fff4e0" position={[-10, 20, 11]} shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-20} shadow-camera-right={20} shadow-camera-top={17} shadow-camera-bottom={-15}
        shadow-bias={-0.0004} shadow-normalBias={0.03} shadow-radius={5} />
      <CameraRig flow={flow} position={position} motion={motion} view={view} />
      <LabelTracker flow={flow} position={position} clock={clock} spots={spots} labels={labels} />
      <Ground palette={palette} stations={flow.stations} />
      {flow.stations.map((station) => (
        <StationView key={station.id} station={station} palette={palette} active={focus.includes(station.id)} />
      ))}
      <Furniture flow={flow} palette={palette} />
      <Movers flow={flow} position={position} clock={clock} palette={palette} />
    </Canvas>
  );
}
