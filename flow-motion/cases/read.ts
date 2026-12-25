// อ่านกรณีใช้งานจากหน้าคู่มือ flow/cases-*.html โดยตรง ฉากกับคู่มือจึงใช้ตัวเลขและข้อความชุดเดียวกันเสมอ

export type Mode = "perpetual" | "periodic";
export interface Line { account: string; side: "Dr" | "Cr"; amount: string }
/** balance = ยอดคงเหลือหลังจบขั้น, said = คู่มือบอกเป็นข้อความหรือบอกเฉพาะยอดของขั้นนี้ */
export type Value = { balance: string } | { said: string };
export interface CaseTile { label: string; unit: string }
export interface CaseStep {
  date: string;
  doc: string;
  name: string;
  detail: string;
  /** ใจความสั้นของเอกสาร เช่น ขอซื้อ 10 ชิ้น */
  says: string;
  note: string;
  /** null = ขั้นนี้ไม่ลงบัญชีในวิธีนั้น */
  lines: Record<Mode, Line[] | null>;
  /** คู่มือยังไม่ได้ระบุคู่บัญชีของขั้นนี้ */
  unposted: boolean;
  values: Value[];
}
export interface Example {
  id: string;
  title: string;
  story: string;
  tiles: CaseTile[];
  opening: Value[];
  steps: CaseStep[];
  expect: string[];
  /** ชื่อบนปุ่มสลับ เช่น รวมใน มีเฉพาะกรณีที่ตัวอย่างคือค่าต่างๆ ของตัวเลือกเดียวกัน */
  option?: string;
  /** สิ่งที่ทำในแต่ละขั้น ใช้ข้อความเดียวกันทุกตัวเลือก ช่องแรกคือเรื่องย่อ */
  acts?: string[];
  /** ใช้ฉากมีเสียงของเจ้าของคู่มือ เช่น purchase/cash ฉากนั้นมีขั้นและตัวเลขของตัวเอง */
  scene?: string;
}
/** choice = ชื่อตัวเลือกที่สลับดูได้ เช่น ประเภทภาษี */
export interface UseCase { id: string; title: string; when: string; care: string[]; choice?: string; examples: Example[] }

interface RawTile { v: string; n: string | null }
interface RawStep { meta: string; plain: string; says: string; detail: string; post: string; t: RawTile[]; act?: string }
interface RawCase { tiles: { label: string; unit: string }[]; steps: RawStep[] }

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", "#39": "'", "#x27": "'" };
const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&(#?\w+);/g, (all, name) => NAMED[name] ?? all)
  .replace(/\s+/g, " ").trim();

function must<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new Error(`อ่านหน้าคู่มือไม่ได้: ${what}`);
  return value;
}

const LINE = /<div class="fc-line fc-(dr|cr)"><span class="fc-side">.*?<\/span><span class="fc-acc">(.*?)<\/span><span class="fc-amt">(.*?)<\/span><\/div>/g;
const isAmount = (line: Line) => /^\d+\.\d{2}$/.test(line.amount);
const readLines = (html: string): Line[] => [...html.matchAll(LINE)].map(([, side, account, amount]) => (
  { account: text(account), side: side === "dr" ? "Dr" : "Cr", amount: text(amount).replaceAll(",", "") }));

function readPost(html: string, where: string): Pick<CaseStep, "lines" | "unposted"> {
  const all = readLines(html);
  if (all.length !== html.split('<div class="fc-line').length - 1) throw new Error(`${where}: อ่านบรรทัดบัญชีไม่ครบ`);
  // บรรทัดที่คู่มือยังไม่ระบุยอด แสดงเป็นคู่บัญชีไม่ได้ จึงบอกเป็นข้อความแทน
  if (all.some((line) => !isAmount(line))) return { lines: { perpetual: null, periodic: null }, unposted: true };
  const unposted = html.includes("fc-unknown-post");
  const blocks = html.split(/(?=<div class="fc-method">)/).filter((part) => part.startsWith('<div class="fc-method">'));
  if (blocks.length === 0) {
    const same = all.length ? all : null;
    return { lines: { perpetual: same, periodic: same }, unposted };
  }
  const pick = (name: string) => {
    const lines = readLines(blocks.find((part) => part.includes(`<em>${name}`)) ?? "");
    return lines.length ? lines : null;
  };
  const lines = { perpetual: pick("Perpetual"), periodic: pick("Periodic") };
  const read = (lines.perpetual?.length ?? 0) + (lines.periodic?.length ?? 0);
  if (read !== all.length) throw new Error(`${where}: แยกบรรทัดบัญชีได้ ${read} จาก ${all.length}`);
  return { lines, unposted };
}

const items = (html: string, box: string) => {
  const found = new RegExp(`<div class="fc-box ${box}">(.*?)</div>`, "s").exec(html);
  return found ? [...found[1].matchAll(/<li>(.*?)<\/li>/gs)].map(([, item]) => text(item)) : [];
};
const readValue = ({ v, n }: RawTile): Value => (n === null ? { said: text(v) } : { balance: n });

/** ชื่อและเรื่องย่อ มีในทุกตัวอย่าง */
const readTexts = (html: string, id: string): Example => ({
  id,
  title: text((/<h3>(.*?)<\/h3>/s.exec(html)?.[1] ?? "").replace(/<span class="fc-ex-label">.*?<\/span>/, "")),
  story: text(must(/<p class="fc-story"[^>]*>(.*?)<\/p>/s.exec(html), `${id} เรื่องย่อ`)[1]),
  tiles: [], opening: [], steps: [], expect: [],
});

function readExample(html: string, id: string, raw: RawCase): Example {
  const [first, ...steps] = raw.steps;
  return {
    ...readTexts(html, id),
    tiles: raw.tiles.map(({ label, unit }) => ({ label: text(label), unit })),
    opening: first.t.map(readValue),
    steps: steps.map((step) => {
      const [date, ...doc] = text(step.meta).split("·");
      return {
        date: date.trim(), doc: doc.join("·").trim(), name: text(step.plain), detail: text(step.detail), says: text(step.says),
        note: text(/<p class="fc-note">(.*?)<\/p>/s.exec(step.post)?.[1] ?? ""),
        ...readPost(step.post, `${id} ${step.meta}`), values: step.t.map(readValue),
      };
    }),
    expect: items(html, "fc-see"),
    ...(first.act ? { acts: raw.steps.map(({ act }) => text(must(act, `${id} กิจกรรม`))) } : {}),
  };
}

export function readCases(html: string): UseCase[] {
  const data = JSON.parse(must(/id="fc-step-data">(.*?)<\/script>/s.exec(html), "ข้อมูลทีละขั้น")[1]) as Record<string, RawCase>;
  const cases = [...html.matchAll(/<article class="fc-case" id="([^"]+)".*?<\/article>/gs)].map(([article, id]): UseCase => {
    const [head, ...parts] = article.split(/(?=<div class="fc-ex[ "])/);
    const readPart = (part: string, index: number): Example => {
      const own = /^<div class="fc-ex" id="([^"]+)"/.exec(part)?.[1] ?? id;
      const scene = /^<div class="fc-ex fc-owner" data-scene="([^"]+)"/.exec(part)?.[1];
      const name = parts.length > 1 ? `${id}-${index + 1}` : id;
      const option = /^<div class="fc-ex"[^>]* data-option="([^"]+)"/.exec(part)?.[1];
      return scene ? { ...readTexts(part, name), scene } : { ...readExample(part, name, must(data[own], `ข้อมูลของ ${own}`)), ...(option ? { option } : {}) };
    };
    const choice = /^<article[^>]* data-choice="([^"]+)"/.exec(article)?.[1];
    return {
      id, ...(choice ? { choice } : {}),
      title: text(must(/<h2 class="fc-title"[^>]*>(.*?)<\/h2>/s.exec(head), `${id} ชื่อ`)[1]).slice(id.length).trim(),
      when: text(must(/<p class="fc-when">(.*?)<\/p>/s.exec(head), `${id} ใช้เมื่อ`)[1]).replace(/^ใช้เมื่อ\s*/, ""),
      care: items(article, "fc-care"),
      examples: parts.map(readPart),
    };
  });
  const read = cases.reduce((sum, item) => sum + item.examples.filter((example) => !example.scene).length, 0);
  if (read !== Object.keys(data).length) throw new Error(`อ่านได้ ${read} ตัวอย่าง จาก ${Object.keys(data).length}`);
  return cases;
}
