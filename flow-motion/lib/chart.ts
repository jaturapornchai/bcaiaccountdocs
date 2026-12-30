// Flow เอกสาร: กล่องละหนึ่งเอกสาร เรียงซ้ายไปขวาจากใบต้นทางไปใบที่ดึงหรืออ้างต่อ ความสัมพันธ์มาจาก builder/doc_links.tsv และ doc_status.tsv

export interface DocState { doc: string; name: string; status: string; left?: string; approval?: string; changed: boolean }
/** rows[0] = ก่อนเริ่ม links[n] = ขั้นที่ n ดึงใบไหน (from) ทำกับใบไหน (on) และออกใบไหน (made) */
export interface DocStatus { rows: DocState[][]; links: { from: string[]; on: string[]; made: string[] }[] }

/** at = ลำดับของใบต้นทาง step = ขั้นที่อ้าง until = ขั้นที่เอาใบนั้นออก */
export interface FlowLink { at: number; step: number; undo?: boolean; until?: number }
/** steps ว่าง = มีอยู่ก่อนเริ่มเรื่อง blocked = ระบบไม่ให้บันทึก kind = ชนิดเอกสารในหน้าตัวเลือก */
export interface FlowDoc { doc: string; name: string; steps: number[]; from: FlowLink[]; blocked?: boolean; kind?: string }

export const CARD = { width: 224, height: 146 };
export const GAP = { x: 46, y: 26 };
const PITCH = { x: CARD.width + GAP.x, y: CARD.height + GAP.y };
/** ช่องในตาราง กล่องทุกใบอยู่บนตารางเดียวกัน ร่องระหว่างช่องจึงว่างให้เส้นเดินเสมอ */
export interface Cell { column: number; row: number }
export interface Layout { cells: Cell[]; columns: number; rows: number }
type Point = [x: number, y: number];

/** จัดวางโดยใช้ไม่เกิน limit ช่องต่อแถว สายที่ยาวกว่านั้นขึ้นแถวใหม่ spread = ใบลูกที่ไม่มีใบต่อ วางเรียงแถวละกี่ใบเมื่อมีตั้งแต่ 3 ใบ */
export function layoutOf(docs: FlowDoc[], limit: number, spread = 1): Layout {
  const all = docs.map((_, at) => at);
  const children = docs.map((_, at) => all.filter((child) => docs[child].from.some((link) => link.at === at)));
  const depth = docs.map(() => -1);
  const deep = (at: number): number => {
    if (depth[at] < 0) depth[at] = docs[at].from.reduce((most, link) => Math.max(most, deep(link.at) + 1), 0);
    return depth[at];
  };
  all.forEach(deep);
  /** ใบที่มีหลายต้นทาง อยู่ต่อจากใบที่ลึกที่สุด ใบแรกก่อน */
  const home = docs.map(({ from }) => from.reduce((best, link) => (best < 0 || depth[link.at] > depth[best] ? link.at : best), -1));
  const line = docs.map(() => 0);
  const place = (at: number, row: number): number => {
    line[at] = row;
    let next = row;
    const mine = children[at].filter((item) => home[item] === at);
    const ends = mine.filter((item) => !children[item].length && docs[item].from.length === 1);
    const many = spread > 1 && ends.length > 2;
    for (const child of many ? mine.filter((item) => !ends.includes(item)) : mine) next = place(child, next);
    if (many) ends.forEach((child, index) => {
      depth[child] = depth[at] + 1 + (index % spread);
      line[child] = next + Math.floor(index / spread);
    });
    if (many) next += Math.ceil(ends.length / spread);
    return Math.max(next, row + 1);
  };
  const first = (at: number) => docs[at].steps[0] ?? Math.min(...children[at].map((child) => docs[child].steps[0])) - 0.5;
  // แยกเป็นสายที่ไม่เกี่ยวกัน เรียงตามใบแรกของสาย
  const group = docs.map(() => -1);
  const groups: number[][] = [];
  for (const start of [...all].sort((a, b) => first(a) - first(b))) {
    if (group[start] >= 0) continue;
    const members: number[] = [];
    const queue = [start];
    while (queue.length) {
      const at = queue.pop()!;
      if (group[at] >= 0) continue;
      group[at] = groups.length;
      members.push(at);
      queue.push(...children[at], ...docs[at].from.map((link) => link.at));
    }
    groups.push(members);
  }
  const cells: Cell[] = docs.map(() => ({ column: 0, row: 0 }));
  let [shelf, tall, used, columns] = [0, 0, 0, 0];
  for (const members of groups) {
    let rows = 0;
    for (const root of members.filter((at) => !docs[at].from.length).sort((a, b) => first(a) - first(b))) rows = place(root, rows);
    const wide = Math.min(limit, Math.max(...members.map((at) => depth[at])) + 1);
    if (used && used + wide > limit) [shelf, tall, used] = [shelf + tall, 0, 0];
    let below = shelf;
    for (let band = 0; members.some((at) => Math.floor(depth[at] / limit) === band); band += 1) {
      const here = members.filter((at) => Math.floor(depth[at] / limit) === band);
      const lines = [...new Set(here.map((at) => line[at]))].sort((a, b) => a - b);
      for (const at of here) cells[at] = { column: used + (depth[at] % limit), row: below + lines.indexOf(line[at]) };
      below += lines.length;
    }
    used += wide;
    tall = Math.max(tall, below - shelf);
    columns = Math.max(columns, used);
  }
  return { cells, columns, rows: shelf + tall };
}

export const cornerOf = ({ column, row }: Cell) => ({ x: GAP.x + column * PITCH.x, y: GAP.y + row * PITCH.y });
/** ขนาดภาพของตารางรวมขอบ */
export const sizeOf = (columns: number, rows: number) => ({ width: GAP.x + columns * PITCH.x, height: GAP.y + rows * PITCH.y });
export const fitOf = (columns: number, rows: number, room: { width: number; height: number }) => {
  const { width, height } = sizeOf(columns, rows);
  return Math.min(room.width / width, room.height / height);
};

/** ลองทุกความกว้างแล้วเลือกแบบที่กล่องใหญ่ที่สุดในจอนี้ ถ้าใหญ่พอกันเลือกแบบต่อออกข้าง */
export function bestLayout(docs: FlowDoc[], room: { width: number; height: number }): Layout {
  let best: Layout | undefined;
  let size = 0;
  for (let limit = Math.max(1, docs.length); limit >= 1; limit -= 1) {
    for (const spread of [1, 2, 3]) {
      const made = layoutOf(docs, limit, spread);
      const fit = Math.min(1, fitOf(made.columns, made.rows, room));
      if (!best || fit > size * 1.04) [best, size] = [made, fit];
    }
  }
  return best!;
}

/** เส้นจากขอบขวาของใบต้นทางไปขอบซ้ายของใบปลายทาง เดินตามร่อง ไม่ลอดใต้กล่องใบอื่น */
export function routeOf(cells: Cell[], from: number, to: number): Point[] {
  const [a, b] = [cells[from], cells[to]];
  const [start, end] = [cornerOf(a), cornerOf(b)];
  const [x1, y1, x2, y2] = [start.x + CARD.width, start.y + CARD.height / 2, end.x, end.y + CARD.height / 2];
  const clear = (row: number) => !cells.some((cell) => cell.row === row && cell.column > a.column && cell.column < b.column);
  if (b.column > a.column && clear(a.row)) return a.row === b.row ? [[x1, y1], [x2, y2]] : [[x1, y1], [x2 - GAP.x / 2, y1], [x2 - GAP.x / 2, y2], [x2, y2]];
  if (b.column > a.column && clear(b.row)) return [[x1, y1], [x1 + GAP.x / 2, y1], [x1 + GAP.x / 2, y2], [x2, y2]];
  const lane = end.y - GAP.y / 2;
  return [[x1, y1], [x1 + GAP.x / 2, y1], [x1 + GAP.x / 2, lane], [x2 - GAP.x / 2, lane], [x2 - GAP.x / 2, y2], [x2, y2]];
}
