import type { Station, StationId } from "../flows/types.ts";
import type { SystemId } from "./systems.ts";

/** โต๊ะที่คีย์งานของแต่ละระบบ */
const OFFICE: Record<SystemId, string> = {
  pu: "ฝ่ายจัดซื้อ", sa: "พนักงานขาย", pos: "แคชเชียร์", ic: "ผู้ดูแลสินค้า", pd: "ผู้วางแผนผลิต", ap: "ผู้คีย์ข้อมูล", ar: "ผู้คีย์ข้อมูล",
  cs: "ผู้คีย์ข้อมูล", bk: "ผู้คีย์ข้อมูล", gl: "ผู้บันทึกรายการ", tx: "ผู้คีย์ข้อมูล", fa: "ผู้ดูแลสินทรัพย์", cl: "ผู้บันทึกรายการ", st: "ผู้ตั้งค่าระบบ",
};
const APPROVER: Partial<Record<SystemId, string>> = { gl: "ผู้ตรวจผ่านรายการ", cl: "ผู้ตรวจปิดงวด" };

type Outer = { name: string; kind: "factory" | "shop"; color: string; role: string; inside?: boolean };
const OUTER: Partial<Record<StationId, Outer>> = {
  supplier: { name: "ผู้ขาย", kind: "factory", color: "#8a6a3f", role: "คนนอกกิจการ ส่งของหรือส่งบิลมาให้เรา" },
  customer: { name: "ลูกค้า", kind: "shop", color: "#8a6a3f", role: "คนนอกกิจการ รับของและจ่ายเงินให้เรา" },
  maker: { name: "ผู้เบิกใช้", kind: "factory", color: "#7a5b2e", role: "หน่วยงานในกิจการที่รับของหรือส่งของเข้าคลัง", inside: true },
  branch: { name: "หน้าร้าน", kind: "shop", color: "#7a5b2e", role: "อีกที่เก็บหนึ่งของกิจการ", inside: true },
  bank: { name: "ธนาคาร", kind: "shop", color: "#1f5f90", role: "คนนอกกิจการ รับฝาก เรียกเก็บเช็ค และตัดเงิน" },
  revenue: { name: "สรรพากร", kind: "shop", color: "#5b4a8a", role: "คนนอกกิจการ รับแบบและเงินภาษี" },
};
/** ระยะระหว่างอาคารด้านหลัง แท่นของแต่ละอาคารจึงไม่ทับกัน */
const GAP = 9.8;
const FIRST = 0.6;

export interface Cast {
  system: SystemId;
  used: Set<StationId>;
  /** จุดที่มีรถขนของวิ่งไป */
  goods: Set<StationId>;
  names: Partial<Record<StationId, string>>;
}

/** วางจุดงานที่กรณีนี้ใช้: คนนอกและอาคารอื่นอยู่ด้านหลัง คลังอยู่ข้างถนน โต๊ะงานอยู่สองฝั่ง */
export function placeStations({ system, used, goods, names }: Cast): Station[] {
  const outer = (Object.keys(OUTER) as StationId[]).filter((id) => used.has(id)).sort((a, b) => Number(goods.has(b)) - Number(goods.has(a)));
  const roads = outer.filter((id) => goods.has(id)).length;
  const right = roads > 1 ? FIRST + GAP + 3.8 : 7.4; // พ้นถนนเส้นที่สอง
  const stations: Station[] = [
    { id: "requester", name: system === "pu" ? "ผู้ขอซื้อ" : "ผู้ขอของ", x: -9.6, z: 2.4, kind: "desk", color: "#3b6ea8", role: "บอกว่าต้องการอะไร จำนวนเท่าไร" },
    { id: "approver", name: APPROVER[system] ?? "ผู้อนุมัติ", x: -6.6, z: -2, kind: "desk", color: "#2a7f5f" },
    { id: system === "pu" ? "purchasing" : "sales", name: OFFICE[system], x: -3.8, z: 2.4, kind: "desk", color: "#6d5bb5", role: "เปิดเอกสารและตั้งค่าของงานนี้" },
    ...outer.map((id, index): Station => {
      const { name, ...rest } = OUTER[id]!;
      return { id, name: names[id] ?? name, x: FIRST + GAP * index, z: -9.4, ...rest, noRoad: !goods.has(id) };
    }),
    { id: "warehouse", name: "คลังสินค้า", x: roads > 1 ? FIRST + GAP / 2 : 4, z: 2.2, kind: "warehouse", color: "#0f766e" },
    { id: "accounting", name: "ฝ่ายบัญชี", x: right, z: -2, kind: "ledger", color: "#b4536a" },
    { id: "finance", name: system === "pos" ? "การเงินร้าน" : "การเงิน", x: right + 2.8, z: 2.4, kind: "safe", color: "#1f7a90" },
  ];
  return stations.filter((station) => used.has(station.id));
}
