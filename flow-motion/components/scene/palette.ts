export type Theme = "light" | "dark";

export interface Palette {
  /** พื้นในกิจการ และพื้นของคนนอกกิจการ */
  plate: string; outer: string;
  brass: string; road: string; line: string; wood: string; wall: string; metal: string;
  /** สีเข้มของรถ ตู้เซฟ และเครื่องพิมพ์ */
  ink: string;
  ivory: string; glass: string;
  /** ตัวหนังสือบนพื้น */
  floorText: string;
  /** ความเข้มของเงา ไฟหลัก และแสงสะท้อนรอบห้อง */
  shadow: number; light: number; studio: number;
}

export const PALETTES: Record<Theme, Palette> = {
  light: {
    plate: "#f5f1e8", outer: "#c3cfca", brass: "#c79a4b", road: "#8f9d97", line: "#f4f1e6", wood: "#cfa877", wall: "#f3efe6",
    metal: "#aab3b8", ink: "#1d3a35", ivory: "#f2e6d3", glass: "#ffe2a6", floorText: "#5d6f67",
    shadow: 0.2, light: 2.3, studio: 0.55,
  },
  dark: {
    plate: "#34463f", outer: "#1d2a27", brass: "#d8ab5c", road: "#0f1916", line: "#8ea69b", wood: "#a9825a", wall: "#8d9b93",
    metal: "#8d9aa1", ink: "#142723", ivory: "#e6d6bd", glass: "#ffd588", floorText: "#c4d4cc",
    shadow: 0.5, light: 1.9, studio: 0.42,
  },
};
