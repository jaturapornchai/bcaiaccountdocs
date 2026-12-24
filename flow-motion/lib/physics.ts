export type Vec3 = [number, number, number];

/** แรงโน้มถ่วงของฉาก (หน่วยฉากต่อวินาทีกำลังสอง) ใช้ค่าเดียวกับของทุกชิ้น */
export const GRAVITY = 9.8;
/** แรงเสียดทานระหว่างกล่องกับกระบะ รถเร่งหรือเบรกเกิน GRIP × GRAVITY กล่องจะไถล */
export const GRIP = 0.5;

export const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/**
 * ของที่ถูกโยนจาก start ให้ถึง end ในเวลา flight พอดี
 * drag คือแรงต้านอากาศต่อมวล ของหนักใช้ 0 แผ่นกระดาษใช้ค่ามากกว่า 0 จึงพุ่งเร็วแล้วค่อยช้าลง
 */
export function thrown(start: Vec3, end: Vec3, flight: number, time: number, drag = 0): { position: Vec3; velocity: Vec3 } {
  const reach = (t: number) => (drag === 0 ? t : (1 - Math.exp(-drag * t)) / drag);
  const slow = Math.exp(-drag * time);
  // ความเร็วปลายของการตกเมื่อมีแรงต้าน ถ้าไม่มีแรงต้านใช้สมการตกอิสระ
  const fall = drag === 0 ? 0 : GRAVITY / drag;
  const drop = (t: number) => (drag === 0 ? (GRAVITY * t * t) / 2 : fall * t);
  const speed = [0, 1, 2].map((axis) =>
    (end[axis] - start[axis] + (axis === 1 ? drop(flight) : 0)) / reach(flight));
  return {
    position: [
      start[0] + speed[0] * reach(time),
      start[1] + speed[1] * reach(time) - drop(time),
      start[2] + speed[2] * reach(time),
    ],
    velocity: [
      speed[0] * slow,
      speed[1] * slow - (drag === 0 ? GRAVITY * time : fall),
      speed[2] * slow,
    ],
  };
}

/** กระเด้งหนึ่งครั้งหลังตกถึงพื้นด้วยความเร็ว speed คืนความสูงจากพื้น */
export function bounce(speed: number, time: number, restitution = 0.2): number {
  const lift = speed * restitution;
  return time < 0 || time > (2 * lift) / GRAVITY ? 0 : lift * time - (GRAVITY * time * time) / 2;
}

/** ออกตัวจากหยุดนิ่ง วิ่ง แล้วเบรกจนหยุด ความเร่งต่อเนื่องไม่กระชาก */
export function ride(distance: number, duration: number, time: number): { travelled: number; acceleration: number } {
  const u = clamp01(time / duration);
  const turn = 2 * Math.PI * u;
  return {
    travelled: distance * (u - Math.sin(turn) / (2 * Math.PI)),
    acceleration: (distance * 2 * Math.PI * Math.sin(turn)) / duration ** 2,
  };
}

/** จังหวะของมือคนที่หยิบของไปวาง: เริ่มนิ่งและจบนิ่ง */
export function carry(t: number): number {
  const u = clamp01(t);
  return u ** 3 * (10 - 15 * u + 6 * u * u);
}

/** แกว่งแล้วค่อยหยุด */
export const swing = (start: number, time: number) =>
  (Number.isFinite(time) ? start * Math.exp(-6 * time) * Math.cos(14 * time) : 0);

/** สปริงหน่วงพอดี เข้าหาเป้าโดยไม่กระตุกและไม่แกว่งเลย ใช้กับกล้อง */
export function spring(value: number, speed: number, goal: number, stiffness: number, delta: number): [number, number] {
  const fade = Math.exp(-stiffness * delta);
  const gap = value - goal;
  const pull = (speed + stiffness * gap) * delta;
  return [goal + (gap + pull) * fade, (speed - stiffness * pull) * fade];
}
