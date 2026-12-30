import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import type { Comparison, Flow, Step, Tile } from "../flows/types.ts";
import { formatBaht, formatFine, groupDigits } from "../lib/money.ts";
import { sideTotal, tileChange, tileValue } from "../lib/results.ts";
import { FLIGHT_MS } from "../lib/reveal.ts";
import type { Reveal } from "../lib/reveal.ts";
import { useCountUp } from "./useCountUp.ts";

export const showAmount = ({ unit, places }: Pick<Tile, "unit" | "places">, value: bigint) =>
  (places ? formatFine(value, places) : unit.startsWith("บาท") ? formatBaht(value) : groupDigits(value));
export const showChange = (tile: Tile, change: bigint) =>
  `${change > 0n ? "+" : "−"}${showAmount(tile, change > 0n ? change : -change)}`;

interface TileProps { flow: Flow; tile: Tile; reveal: Reveal; onPick: (tile: Tile) => void }

/** ช่องยอดหนึ่งช่อง กดเพื่อฟังว่ายอดนี้คืออะไร */
function TileCard({ flow, tile, reveal, onPick }: TileProps) {
  const index = flow.tiles.indexOf(tile);
  const seen = reveal.seen("tile", index);
  const change = tileChange(flow, tile, reveal.position);
  const value = tileValue(flow, tile, reveal.position);
  const shown = useCountUp(seen ? value : value - change, reveal.live, FLIGHT_MS);
  const changed = seen && change !== 0n;
  return (
    <button type="button" className="tile" data-tile={index} data-changed={changed} data-now={reveal.now("tile", index)}
      title={tile.hint} onClick={() => onPick(tile)}>
      <span className="tile-label">{tile.label}</span>
      <span className="tile-value">
        {changed && <i key={reveal.position} aria-hidden="true">{change > 0n ? "▲" : "▼"}</i>}
        <b>{showAmount(tile, shown)}</b> <small>{tile.unit}</small>{changed && <em className="tile-delta">{showChange(tile, change)}</em>}
      </span>
      <span className="tile-change">
        {changed ? `เดิม ${showAmount(tile, value - change)} ${change > 0n ? "เพิ่ม" : "ลด"} ${showAmount(tile, change > 0n ? change : -change)}` : tile.hint}
      </span>
    </button>
  );
}

/** ยอดของเรากับยอดที่ค้างกับคนนอกแยกกลุ่มกัน จะได้ไม่ปนกับขั้นตอนในกิจการ */
function Balances(props: Omit<TileProps, "tile">) {
  const groups = [
    { name: "ในกิจการ", tiles: props.flow.tiles.filter((tile) => !tile.outsider) },
    { name: "ยอดที่ค้างกับคนนอกกิจการ", tiles: props.flow.tiles.filter((tile) => tile.outsider) },
  ].filter(({ tiles }) => tiles.length > 0);
  return groups.map(({ name, tiles }, index) => (
    <div key={name} className="group" data-outsider={index > 0}>
      {groups.length > 1 && <h3>{name}</h3>}
      <div className="tiles">
        {tiles.map((tile) => <TileCard key={tile.label} tile={tile} {...props} />)}
      </div>
    </div>
  ));
}

/** แท่งใต้ยอดรวม ยาวตามบรรทัดที่เผยแล้ว สองฝั่งจึงยาวเท่ากันเมื่อบัญชีสมดุล */
function Total({ part, full }: { part: bigint; full: bigint }) {
  const width = full === 0n ? 0 : Number((part * 100n) / full);
  return <td>{formatBaht(part)}<span className="bar"><i style={{ width: `${width}%` }} /></span></td>;
}

function Entry({ flow, step, reveal }: { flow: Flow; step: Step; reveal: Reveal }) {
  const lines = step.gl ?? [];
  const open = lines.filter((_, index) => reveal.seen("line", index));
  const total = sideTotal(lines, "Dr");
  const balanced = total === sideTotal(lines, "Cr");
  return (
    <table>
      <thead><tr><th scope="col">บัญชี</th><th scope="col">เดบิต</th><th scope="col">เครดิต</th></tr></thead>
      <tbody>
        {lines.map((line, index) => {
          const account = flow.accounts[line.account];
          return (
            <tr key={line.account + line.side} className="line" data-seen={reveal.seen("line", index)}
              data-now={reveal.now("line", index)}>
              <th scope="row" data-side={line.side}>{account.name} {account.code && <code>{account.code}</code>}</th>
              <td>{line.side === "Dr" ? formatBaht(line.amount) : ""}</td>
              <td>{line.side === "Cr" ? formatBaht(line.amount) : ""}</td>
            </tr>
          );
        })}
      </tbody>
      <tfoot data-seen={reveal.seen("balance")} data-now={reveal.now("balance")}>
        <tr>
          <th scope="row"><span>{balanced ? "✓ เดบิตเท่ากับเครดิต" : "เดบิตไม่เท่ากับเครดิต"}</span></th>
          <Total part={sideTotal(open, "Dr")} full={total} />
          <Total part={sideTotal(open, "Cr")} full={total} />
        </tr>
      </tfoot>
    </table>
  );
}

function Compare({ head, rows, reveal }: Comparison & { reveal: Reveal }) {
  return (
    <table className="compare">
      <thead><tr>{head.map((name) => <th key={name} scope="col">{name}</th>)}</tr></thead>
      <tbody>
        {rows.map(({ name, cells, current }, index) => (
          <tr key={name} className="line" data-current={current} data-seen={reveal.seen("line", index)}
            data-now={reveal.now("line", index)}>
            <th scope="row">{name}</th>
            {cells.map((cell, column) => <td key={head[column + 1]}>{cell}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Accounting({ flow, step, reveal }: { flow: Flow; step: Step | undefined; reveal: Reveal }) {
  if (!step) return <p className="empty">กดเดินหน้าเพื่อเริ่มงาน</p>;
  if (step.gl) {
    return (
      <>
        <Entry flow={flow} step={step} reveal={reveal} />
        <p className="note">มีผลในบัญชีเมื่อผู้มีสิทธิ์ผ่านรายการแล้ว</p>
      </>
    );
  }
  if (step.checks) {
    return (
      <ul className="checks">
        {step.checks.map((check, index) => (
          <li key={check} className="line" data-seen={reveal.seen("line", index)}
            data-now={reveal.now("line", index)}>{check}</li>
        ))}
      </ul>
    );
  }
  if (step.compare) return <Compare {...step.compare} reveal={reveal} />;
  const still = flow.tiles.every((tile) => tileChange(flow, tile, reveal.position) === 0n);
  return (
    <p className="same" data-seen={reveal.seen("same")} data-now={reveal.now("same")}>
      <b>{still ? "ยอดทุกช่องเท่าเดิม" : "เงินและหนี้ยังเท่าเดิม"}</b>ขั้นนี้ยังไม่ลงบัญชี
    </p>
  );
}

/** ยอดสะสมทุกขั้นในตารางเดียว ขั้นที่ยังไม่ถึงเว้นว่างไว้ ถ้ายาวกว่าที่ว่าง ตารางเลื่อนตามขั้นปัจจุบันเอง */
function History({ flow, reveal, facts }: { flow: Flow; reveal: Reveal; facts?: string[] }) {
  const tiles = flow.tiles.filter((tile) => tile.column);
  const settled = reveal.seen("history") ? reveal.position : reveal.position - 1;
  const table = useRef<HTMLTableElement>(null);
  useEffect(() => {
    const box = table.current?.parentElement;
    const row = table.current?.tBodies[0].rows[Math.max(settled - 1, 0)];
    if (box && row) box.scrollTop = row.offsetTop - (box.clientHeight - row.offsetHeight) / 2;
  }, [flow, settled]);
  return (
    <table className="history" ref={table}>
      <thead>
        <tr><th scope="col">ขั้น</th>{tiles.map((tile) => <th key={tile.label} scope="col" title={tile.label} data-long={(tile.column?.length ?? 0) > 11}>{tile.column}</th>)}</tr>
      </thead>
      <tbody>
        {flow.steps.map((step, index) => {
          const position = index + 1;
          return (
            <tr key={step.id} data-state={position === settled ? "now" : position < settled ? "done" : "next"}
              data-quiet={tiles.every((tile) => tileChange(flow, tile, position) === 0n)}>
              <th scope="row">{step.title}{facts ? <small>{facts[index]}</small> : step.doc && <code title={`รหัสเอกสาร trans_flag ${step.doc.flag}`}> {step.doc.flag}</code>}</th>
              {tiles.map((tile) => (
                <td key={tile.label}>{position <= settled ? showAmount(tile, tileValue(flow, tile, position)) : ""}</td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function tilesHeading(flow: Flow, step: Step | undefined, { cue }: Reveal): string {
  if (cue?.kind === "tile") return `${flow.tiles[cue.index].label}: ${flow.tiles[cue.index].hint}`;
  return step ? `ยอดหลังขั้น${step.title}` : "ยอดก่อนเริ่มงาน";
}

function entryHeading(step: Step | undefined): string {
  if (step?.compare) return "เอกสารชุดเดียวกัน คิดต้นทุนต่างวิธี";
  if (step?.checks) return "สิ่งที่ควรเห็นเมื่อตรวจสอบ";
  return `รายการบัญชี${step ? `ของขั้น${step.title}` : ""}`;
}

/** ข้อความเต็มที่ต่างจากใจความแค่คำว่า "จำนวน" ไม่ต้องแสดงซ้ำ */
const plain = (text: string) => text.replace(/จำนวน|เงิน|สินค้า|[\s=@]|ชิ้นละ/g, "");

/** คำอธิบายของขั้นที่เลือกอยู่ อยู่บนสุดของฝั่งผลลัพธ์ จึงอ่านไล่ลงมาได้ทางเดียว ไม่ต้องมองซ้ายขวาสลับกัน */
function ThisDocument({ flow, position, facts, names, story }: CaseDocuments & { flow: Flow }) {
  const step = flow.steps[position - 1];
  if (!step) return <section className="this-doc" data-start="true"><h2>เรื่องย่อ</h2><p className="story">{story}</p></section>;
  const still = !step.checks && !step.compare && flow.tiles.every((tile) => tileChange(flow, tile, position) === 0n);
  return (
    <section className="this-doc" aria-label="เอกสารขั้นนี้" aria-live="polite">
      <h2><small>ขั้นที่ {position} จาก {flow.steps.length}</small> {names?.[position - 1] ?? step.title} {step.menu && (names ? <small>{step.menu}</small> : <a href={step.manual}>{step.menu}</a>)}</h2>
      <p className="fact">{facts[position - 1]}</p>
      {plain(step.what) !== plain(facts[position - 1]) && <p>{step.what}</p>}
      {(still || step.why) && <p className="why">{still && <b>ยอดยังไม่เปลี่ยน </b>}{step.why}</p>}
    </section>
  );
}

/** เหนือปุ่มคือสิ่งที่ทำ ใต้ปุ่มคือผลที่เปลี่ยนตามตัวเลือก ทั้งชุดติดอยู่บนสุด เลื่อนลงไปแล้วยังสลับเทียบได้ */
function ThisChoice({ flow, position, names, choice }: Pick<CaseDocuments, "position" | "names"> & { flow: Flow; choice: Choice }) {
  const step = flow.steps[position - 1];
  return (
    <div className="this-choice">
      <section className="this-doc" data-start={!step} aria-label="เอกสารขั้นนี้" aria-live="polite">
        <h2>{step ? <><small>ขั้นที่ {position} จาก {flow.steps.length}</small> {names?.[position - 1] ?? step.title} <small>{step.menu}</small></> : "เรื่องย่อ"}</h2>
        <p className={step ? "fact" : "story"}>{choice.acts[position]}</p>
      </section>
      <div className="outcome">
        {choice.switcher}
        <p className="fact" aria-live="polite">{choice.results[position]}</p>
      </div>
    </div>
  );
}

/** แสดงในหน้าของกรณีใช้งาน: ขั้นที่เลือกอยู่ และใจความสั้นของทุกขั้น */
interface CaseDocuments {
  position: number;
  facts: string[];
  /** ชื่อเอกสารเต็ม ถ้าไม่ใส่ใช้ชื่อย่อของขั้น */
  names?: string[];
  story: string;
  method?: Method;
  choice?: Choice;
  /** ตัวเลือกของระบบที่ต้องตั้ง แสดงตอนเริ่มและตอนตรวจผล */
  settings?: ReactNode;
  /** ตัวเลือกที่มีผลกับเอกสารของขั้นนี้ */
  links?: ReactNode;
  /** สถานะเอกสารหลังจบขั้นนี้ */
  states?: ReactNode;
  /** ต้นทุนเข้าออกของเอกสารที่กระทบสต็อก */
  costs?: ReactNode;
}

/** ตัวเลือกที่เปลี่ยนตัวเลขทั้งกรณี acts = กิจกรรมที่เหมือนกันทุกตัวเลือก results = ผลของตัวเลือกนี้ details = ที่มาของผล ช่องแรกคือก่อนเริ่ม */
export interface Choice { switcher: ReactNode; acts: string[]; results: string[]; details?: string[] }

/** วิธีลงบัญชีสินค้าที่เลือกอยู่ พร้อมข้อความของแต่ละขั้นว่าอีกวิธีลงต่างกันตรงไหน */
export interface Method { switcher: ReactNode; notes: string[] }

export function ResultPanel({ flow, reveal, onPick, documents }: Omit<TileProps, "tile"> & { documents?: CaseDocuments }) {
  const step = flow.steps[reveal.position - 1];
  const panel = useRef<HTMLElement>(null);
  // จอเตี้ยฝั่งนี้ยาวกว่าจอ เลื่อนตามจุดที่กำลังเผยเอง
  useEffect(() => {
    if (!reveal.live) return;
    const spot = reveal.cue?.kind === "history" ? '.history [data-state="now"]' : '[data-now="true"]';
    panel.current?.querySelector(spot)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [reveal.live, reveal.cue]);
  return (
    <aside ref={panel} className="results" aria-label="ผลลัพธ์" data-spot={reveal.cue?.kind}>
      {documents && (documents.choice ? <ThisChoice flow={flow} {...documents} choice={documents.choice} /> : <ThisDocument flow={flow} {...documents} />)}
      {documents?.choice?.details?.[documents.position] && <p className="outcome-detail">{documents.choice.details[documents.position]}</p>}
      {(!step || step.checks) && documents?.settings}
      {documents?.states}
      <section className="summary">
        <h2>{tilesHeading(flow, step, reveal)}</h2>
        <Balances flow={flow} reveal={reveal} onPick={onPick} />
      </section>
      {documents?.links}
      <section className="past">
        <h2>เอกสารและยอดทุกขั้น</h2>
        <div className="history-box"><History flow={flow} reveal={reveal} facts={documents?.facts} /></div>
      </section>
      {documents?.costs}
      <section className="entry">
        <h2>{entryHeading(step)}</h2>
        {documents?.method && !step?.checks && !step?.compare && (
          <div className="method">{documents.method.switcher}{step && <p>{documents.method.notes[reveal.position - 1]}</p>}</div>
        )}
        <Accounting flow={flow} step={step} reveal={reveal} />
      </section>
      <p className="note">{flow.example}{!documents && flow.steps.some((item) => item.doc) && <> · เลขท้ายชื่อขั้นคือรหัสเอกสาร <code>trans_flag</code></>}</p>
    </aside>
  );
}
