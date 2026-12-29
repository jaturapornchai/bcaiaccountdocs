import { net } from "../lib/costs.ts";
import type { CostRow, Costs } from "../lib/costs.ts";
import { formatBaht, formatFine, groupDigits } from "../lib/money.ts";

interface Props { costs: Costs; position: number; periodic: boolean }

/** เอกสารที่กระทบสต็อก: จำนวนและต้นทุนที่เข้าออก เทียบกับราคาในบิลและยอดที่ลงบัญชีสินค้า บรรทัดรวมบอกว่าสต็อกกับบัญชีตรงกันไหม */
export function CostTable({ costs: { rows, places }, position, periodic }: Props) {
  if (!rows.length) return null;
  const fine = (value: bigint) => (places > 2 ? formatFine(value, places) : formatBaht(value));
  // ของเข้าหรือออกแต่ทุนเป็นศูนย์ ต้องเห็นว่าเป็นศูนย์ ไม่ใช่ช่องว่าง
  const show = ({ cost, quantity }: CostRow, side: "in" | "out") => (cost && (cost[side] || quantity[side]) ? fine(cost[side]) : "");
  const cent = 10n ** BigInt(places - 2);
  const hasBill = rows.some(({ bill }) => bill !== null);
  const seen = rows.filter((row) => row.position <= position);
  const total = (pick: (row: CostRow) => bigint) => seen.reduce((sum, row) => sum + pick(row), 0n);
  const [into, out] = [total(({ cost }) => cost?.in ?? 0n), total(({ cost }) => cost?.out ?? 0n)];
  const booked = total(({ ledger }) => (ledger ? net(ledger) : 0n));
  const opened = total(({ cost, opening }) => (opening && cost ? net(cost) : 0n));
  const gap = into - out - opened - booked * cent;
  const same = gap === 0n;
  const entry = ({ ledger }: CostRow) => ledger && [ledger.in && `${formatBaht(ledger.in)} Dr`, ledger.out && `${formatBaht(ledger.out)} Cr`].filter(Boolean).join(" / ");
  return (
    <section className="costs">
      <h2>ต้นทุนเข้าออกของเอกสารที่กระทบสต็อก</h2>
      <div className="history-box">
        <table className="history">
          <thead><tr>
            <th scope="col">ขั้น</th><th scope="col">จำนวนเข้า</th><th scope="col">จำนวนออก</th>{hasBill && <th scope="col">ราคาในบิล</th>}
            <th scope="col">ต้นทุนเข้า</th><th scope="col">ต้นทุนออก</th><th scope="col">ลงบัญชีสินค้า</th>
          </tr></thead>
          <tbody>
            {rows.map((row) => {
              const shown = row.position <= position;
              return (
                <tr key={row.position} data-state={row.position === position ? "now" : shown ? "done" : "next"}>
                  <th scope="row">{row.title}{row.why && <small>{row.why}</small>}</th>
                  <td>{shown && row.quantity.in ? groupDigits(row.quantity.in) : ""}</td>
                  <td>{shown && row.quantity.out ? groupDigits(row.quantity.out) : ""}</td>
                  {hasBill && <td>{shown && row.bill !== null ? formatBaht(row.bill) : ""}</td>}
                  <td>{shown ? show(row, "in") : ""}</td>
                  <td>{shown ? show(row, "out") : ""}</td>
                  <td>{shown && (entry(row) || <small>{row.opening ? "ลงในงบยกมา" : periodic ? "ลงตอนปิดงวด" : "ไม่ลงในขั้นนี้"}</small>)}</td>
                </tr>
              );
            })}
          </tbody>
          {seen.length > 0 && (
            <tfoot><tr>
              <th scope="row">รวมถึงขั้นนี้</th><td /><td />{hasBill && <td />}
              <td>{fine(into)}</td><td>{fine(out)}</td>
              <td>{booked === 0n ? formatBaht(0n) : `${formatBaht(booked < 0n ? -booked : booked)} ${booked < 0n ? "Cr" : "Dr"}`}{!periodic && (same ? " ✓" : "")}</td>
            </tr></tfoot>
          )}
        </table>
      </div>
      <p className="note">
        {periodic ? "แบบสิ้นงวดยังไม่ลงต้นทุนขายทุกบิล จึงเทียบกับบัญชีได้ตอนปิดงวด" : same ? `✓ ต้นทุนเข้าลบออก${opened ? " ไม่นับยอดยกมา" : ""} เท่ากับยอดสุทธิที่ลงบัญชีสินค้า` : `ต้นทุนเข้าลบออก กับบัญชีสินค้า ยังต่างกัน ${fine(gap < 0n ? -gap : gap)} บาท`}
        {hasBill && " · ราคาในบิลคือราคาที่พิมพ์ ยังไม่ปรับตามประเภทภาษี"}
      </p>
    </section>
  );
}
