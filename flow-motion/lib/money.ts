// เงินทุกค่าเก็บเป็นสตางค์แบบจำนวนเต็ม (bigint) ไม่ผ่านเลขทศนิยมฐานสอง
export function baht(text: string): bigint {
  const match = /^(-?)(\d+)\.(\d{2})$/.exec(text);
  if (!match) throw new Error(`รูปแบบเงินไม่ถูกต้อง: ${text}`);
  const value = BigInt(match[2] + match[3]);
  return match[1] ? -value : value;
}

export function groupDigits(value: bigint): string {
  const digits = (value < 0n ? -value : value).toString();
  return (value < 0n ? "-" : "") + digits.replace(/\B(?=(\d{3})+$)/g, ",");
}

export function formatBaht(value: bigint): string {
  const abs = value < 0n ? -value : value;
  return `${value < 0n ? "-" : ""}${groupDigits(abs / 100n)}.${(abs % 100n).toString().padStart(2, "0")}`;
}
