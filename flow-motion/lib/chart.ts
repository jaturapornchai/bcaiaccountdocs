// Flow เอกสาร: กล่องละหนึ่งเอกสาร เรียงซ้ายไปขวาจากใบต้นทางไปใบที่ดึงหรืออ้างต่อ ความสัมพันธ์มาจาก builder/doc_links.tsv และ doc_status.tsv

export interface DocState { doc: string; name: string; status: string; left?: string; approval?: string; changed: boolean }
/** rows[0] = ก่อนเริ่ม links[n] = ขั้นที่ n ดึงใบไหน (from) ทำกับใบไหน (on) และออกใบไหน (made) */
export interface DocStatus { rows: DocState[][]; links: { from: string[]; on: string[]; made: string[] }[] }

/** at = ลำดับของใบต้นทาง step = ขั้นที่อ้าง until = ขั้นที่เอาใบนั้นออก */
export interface FlowLink { at: number; step: number; undo?: boolean; until?: number }
/** steps ว่าง = มีอยู่ก่อนเริ่มเรื่อง blocked = ระบบไม่ให้บันทึก */
export interface FlowDoc { doc: string; name: string; steps: number[]; from: FlowLink[]; blocked?: boolean }

export interface Spot { column: number; row: number }
/** loose = ทุกใบที่ไม่ได้อ้างถึงกัน วางเรียงใต้ผัง */
export interface Layout { spots: Spot[]; columns: number; rows: number; loose: number[] }

export function layoutOf(docs: FlowDoc[]): Layout {
  const children = docs.map((_, at) => docs.flatMap(({ from }, child) => (from.some((link) => link.at === at) ? [child] : [])));
  const depth = docs.map(() => -1);
  const deep = (at: number): number => {
    if (depth[at] < 0) depth[at] = docs[at].from.reduce((most, link) => Math.max(most, deep(link.at) + 1), 0);
    return depth[at];
  };
  docs.forEach((_, at) => deep(at));
  /** ใบที่มีหลายต้นทาง อยู่ต่อจากใบที่ลึกที่สุด ใบแรกก่อน */
  const home = docs.map(({ from }) => from.reduce((best, link) => (best < 0 || depth[link.at] > depth[best] ? link.at : best), -1));
  const spots: Spot[] = docs.map(() => ({ column: 0, row: 0 }));
  const place = (at: number, row: number): number => {
    spots[at] = { column: depth[at], row };
    let next = row;
    for (const child of children[at].filter((item) => home[item] === at)) next = place(child, next);
    return Math.max(next, row + 1);
  };
  const linked = docs.map(({ from }, at) => from.length > 0 || children[at].length > 0);
  let rows = 0;
  // ต้นทางเรียงตามใบที่ดึงไปใช้ก่อน ใบที่มีอยู่ก่อนเริ่มเรื่องจึงอยู่ข้างใบที่อ้างมัน
  const first = (at: number) => docs[at].steps[0] ?? Math.min(...children[at].map((child) => docs[child].steps[0])) - 0.5;
  const roots = docs.map((_, at) => at).filter((at) => linked[at] && !docs[at].from.length).sort((a, b) => first(a) - first(b));
  for (const root of roots) rows = place(root, rows);
  return {
    spots, rows, loose: docs.map((_, at) => at).filter((at) => !linked[at]),
    columns: Math.max(0, ...docs.map((_, at) => (linked[at] ? depth[at] + 1 : 0))),
  };
}
