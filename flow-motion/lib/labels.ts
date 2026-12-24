/** กรอบบนภาพ หน่วยพิกเซล x คือกึ่งกลางแนวนอน y คือขอบล่าง */
export interface Frame { x: number; y: number; width: number; height: number }

const RISE = 12;
const GAP = 4;
const EDGE = 6;
/** ที่วางที่ลองได้รอบกล่อง ใกล้กล่องก่อน ยกขึ้นตรงๆ ก่อนเยื้องข้าง */
const PLACES = [0, 1, 2, 3, 4].flatMap((row) => [0, -1, 1, -2, 2].map((side) => ({ row, side })));

export function clampX(x: number, width: number, viewWidth: number) {
  const half = width / 2 + EDGE;
  return Math.max(half, Math.min(viewWidth - half, x));
}

function overlap(a: Frame, b: Frame) {
  const width = Math.min(a.x + a.width / 2, b.x + b.width / 2) - Math.max(a.x - a.width / 2, b.x - b.width / 2);
  const height = Math.min(a.y, b.y) - Math.max(a.y - a.height, b.y - b.height);
  return Math.max(width, 0) * Math.max(height, 0);
}

/** วางป้ายเหนือกล่องให้อยู่ในกรอบภาพ และไม่ทับป้ายที่วางไปแล้ว ถ้าไม่มีที่ว่างเลยให้ทับน้อยที่สุด */
export function placeTag(anchor: { x: number; y: number }, size: { width: number; height: number }, viewWidth: number, taken: Frame[]): Frame {
  let best: Frame | undefined;
  let least = Infinity;
  for (const { row, side } of PLACES) {
    const frame = {
      ...size,
      x: clampX(anchor.x + side * (size.width / 2 + GAP), size.width, viewWidth),
      y: Math.max(anchor.y - RISE - row * (size.height + GAP), size.height + EDGE),
    };
    const covered = taken.reduce((sum, other) => sum + overlap(frame, other), 0);
    if (covered < least) [best, least] = [frame, covered];
    if (covered === 0) break;
  }
  return best!;
}
