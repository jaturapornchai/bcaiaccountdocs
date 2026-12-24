import type { Calc, Unit } from "../flows/types.ts";
import { formatBaht, groupDigits } from "./money.ts";

/** เศษส่วนแม่นยำ [ตัวเศษ, ตัวส่วน] ไม่ผ่านเลขทศนิยมฐานสอง */
type Ratio = readonly [bigint, bigint];

const numberRatio = (text: string): Ratio => {
  const [whole, part = ""] = text.replaceAll(",", "").split(".");
  return [BigInt(whole + part), 10n ** BigInt(part.length)];
};

/** คิดค่าของสูตรที่เขียนบนหน้าจอ รองรับ + − × ÷ % และวงเล็บ */
export function evaluate(formula: string): Ratio {
  const tokens = formula.match(/\d[\d,]*(?:\.\d+)?|[()+−×÷%]/g) ?? [];
  if (tokens.join("") !== formula.replaceAll(" ", "")) throw new Error(`อ่านสูตรไม่ได้: ${formula}`);
  const atom = (): Ratio => {
    const token = tokens.shift();
    let value: Ratio;
    if (token === "(") {
      value = sum();
      if (tokens.shift() !== ")") throw new Error(`วงเล็บไม่ครบ: ${formula}`);
    } else if (token && /\d/.test(token)) value = numberRatio(token);
    else throw new Error(`สูตรไม่ครบ: ${formula}`);
    if (tokens[0] !== "%") return value;
    tokens.shift();
    return [value[0], value[1] * 100n];
  };
  const product = (): Ratio => {
    let value = atom();
    while (tokens[0] === "×" || tokens[0] === "÷") {
      const times = tokens.shift() === "×";
      const [top, bottom] = atom();
      value = times ? [value[0] * top, value[1] * bottom] : [value[0] * bottom, value[1] * top];
    }
    return value;
  };
  const sum = (): Ratio => {
    let value = product();
    while (tokens[0] === "+" || tokens[0] === "−") {
      const sign = tokens.shift() === "+" ? 1n : -1n;
      const [top, bottom] = product();
      value = [value[0] * bottom + sign * top * value[1], value[1] * bottom];
    }
    return value;
  };
  const value = sum();
  if (tokens.length) throw new Error(`สูตรมีส่วนเกิน: ${formula}`);
  return value;
}

/** ปัดครึ่งขึ้นเป็นจำนวนเต็ม (RoundHalfUp) คืนด้วยว่ามีเศษหรือไม่ */
function roundHalfUp([top, bottom]: Ratio): { value: bigint; exact: boolean } {
  const size = top < 0n ? -top : top;
  const value = (size * 2n + bottom) / (bottom * 2n);
  return { value: top < 0n ? -value : value, exact: size % bottom === 0n };
}

const decimal = (value: bigint, places: number) => {
  const digits = value.toString().padStart(places + 1, "0");
  return `${digits.slice(0, -places)}.${digits.slice(-places)}`;
};

/** หนึ่งบรรทัดวิธีคำนวณ ผลลัพธ์คิดจากสูตรที่แสดงเสมอ tile = ช่องยอดที่ผลนี้ไปลง */
export function calc(label: string, formula: string, unit: Unit, tile?: string): Calc {
  const [top, bottom] = evaluate(formula);
  const scale = unit.startsWith("บาท") ? 100n : 1n; // เงินเก็บเป็นสตางค์ จำนวนเป็นจำนวนเต็ม
  const { value, exact } = roundHalfUp([top * scale, bottom]);
  if (exact) return { label, formula, result: value, unit, tile };
  const fine = roundHalfUp([top * 1000n, bottom]);
  if (unit === "บาท" && fine.exact) return { label, formula, result: value, unit, tile, before: decimal(fine.value, 3) };
  // ทุนต่อหน่วยหารไม่ลงตัวได้ เพราะเป็นค่าที่แสดงให้ดู ยอดเงินคิดจากเศษส่วนเต็มเสมอ
  if (unit.startsWith("บาทต่อ") && top >= 0n) return { label, formula, result: value, unit, tile, before: `${decimal((top * 10000n) / bottom, 4)}…` };
  throw new Error(`ผลมีเศษที่ยังไม่ได้กำหนดวิธีปัด: ${formula}`);
}

/** ยอดเดิมบวกหรือลบยอดของขั้นนี้ ลงช่องยอดชื่อเดียวกัน */
export function running(label: string, before: bigint, change: bigint, unit: Unit): Calc {
  const show = unit.startsWith("บาท") ? formatBaht : groupDigits;
  return calc(label, `${show(before)} ${change < 0n ? "−" : "+"} ${show(change < 0n ? -change : change)}`, unit, label);
}
