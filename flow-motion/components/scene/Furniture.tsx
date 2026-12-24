import type { Flow } from "../../flows/types.ts";
import {
  CASH_BOX, cashSpot, cashStations, PAPER, paperRests, PRINTER, printerSpot, printerStations,
} from "../../lib/layout.ts";
import type { Vec3 } from "../../lib/physics.ts";
import { Block } from "./Block.tsx";
import type { Palette } from "./palette.ts";

/** ขาตั้งเอกสารเส้นบาง เอนเท่ากับเอกสาร ตอนยังไม่มีเอกสารจึงไม่บังของข้างหลัง */
function Holder({ spot, palette }: { spot: Vec3; palette: Palette }) {
  const low = -PAPER.height / 2;
  return (
    <group position={spot} rotation={[PAPER.lean, 0, 0]}>
      {[-0.3, 0.3].map((x) => (
        <Block key={x} size={[0.045, 0.8, 0.04]} color={palette.brass} finish="metal" position={[x, low + 0.4, -0.06]} radius={0.018} />
      ))}
      <Block size={[0.66, 0.045, 0.04]} color={palette.brass} finish="metal" position={[0, low + 0.78, -0.06]} radius={0.018} />
      <Block size={[0.96, 0.05, 0.2]} color={palette.brass} finish="metal" position={[0, low - 0.01, 0.03]} radius={0.02} />
      <Block size={[0.96, 0.07, 0.035]} color={palette.brass} finish="metal" position={[0, low + 0.05, 0.115]} radius={0.015} />
      <Block size={[0.045, 0.8, 0.04]} color={palette.brass} finish="metal" position={[0, low + 0.36, -0.22]}
        rotation={[-PAPER.lean * 1.7, 0, 0]} radius={0.018} />
    </group>
  );
}

function Printer({ spot, palette }: { spot: Vec3; palette: Palette }) {
  return (
    <group position={spot}>
      <Block size={[PRINTER.width, PRINTER.height, PRINTER.depth]} color={palette.ink} finish="gloss" radius={0.1} />
      <Block size={[PRINTER.width - 0.12, 0.02, 0.14]} color="#060d0b" position={[0, PRINTER.height / 2, 0]} radius={0.005} />
      <Block size={[0.7, 0.16, 0.04]} color={palette.metal} finish="metal" position={[0, -0.1, PRINTER.depth / 2]} radius={0.01} />
      <Block size={[0.1, 0.06, 0.04]} color="#4ade80" glow={0.8} position={[0.45, 0.3, PRINTER.depth / 2]} radius={0.01} />
    </group>
  );
}

/** กล่องเงินเปิดฝา spot คือกึ่งกลางปากกล่อง */
function CashBox({ spot, palette }: { spot: Vec3; palette: Palette }) {
  const { width, height, depth } = CASH_BOX;
  return (
    <group position={[spot[0], spot[1] - height / 2, spot[2]]}>
      {[-1, 1].map((side) => (
        <Block key={side} size={[0.07, height, depth]} color={palette.brass} finish="metal" position={[side * (width / 2 - 0.035), 0, 0]} radius={0.02} />
      ))}
      {[-1, 1].map((side) => (
        <Block key={side} size={[width, height, 0.07]} color={palette.brass} finish="metal" position={[0, 0, side * (depth / 2 - 0.035)]} radius={0.02} />
      ))}
      <Block size={[width - 0.1, 0.02, depth - 0.1]} color="#1c0d02" position={[0, height / 2 - 0.05, 0]} radius={0.005} />
    </group>
  );
}

/** ของใช้ที่มีเฉพาะจุดซึ่งงานนี้ใช้จริง */
export function Furniture({ flow, palette }: { flow: Flow; palette: Palette }) {
  return (
    <>
      {paperRests(flow).map((spot) => <Holder key={spot.join()} spot={spot} palette={palette} />)}
      {printerStations(flow).map((station) => <Printer key={station.id} spot={printerSpot(station)} palette={palette} />)}
      {cashStations(flow).map((station) => <CashBox key={station.id} spot={cashSpot(station)} palette={palette} />)}
    </>
  );
}
