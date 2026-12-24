import type { Flow, Tile } from "../flows/types.ts";

/** ยอดของช่องผลลัพธ์หลังทำถึงขั้นที่ position (0 = ยังไม่เริ่ม) */
export function tileValue(flow: Flow, tile: Tile, position: number): bigint {
  const { source } = tile;
  if ("quantity" in source) {
    return flow.steps
      .slice(0, position)
      .reduce((sum, step) => sum + (step.quantity?.[source.quantity] ?? 0n), flow.opening?.[source.quantity] ?? 0n);
  }
  const total = (accounts: string[] = []) =>
    accounts.reduce((sum, account) => sum + accountBalance(flow, account, position), 0n);
  return total(source.plus) - total(source.minus);
}

/** ยอดที่เปลี่ยนในขั้นนี้ */
export function tileChange(flow: Flow, tile: Tile, position: number): bigint {
  return position > 0 ? tileValue(flow, tile, position) - tileValue(flow, tile, position - 1) : 0n;
}

export function accountBalance(flow: Flow, account: string, position: number): bigint {
  const { normal } = flow.accounts[account];
  return flow.steps
    .slice(0, position)
    .flatMap((step) => step.gl ?? [])
    .filter((line) => line.account === account)
    .reduce((sum, line) => (line.side === normal ? sum + line.amount : sum - line.amount), 0n);
}

export function sideTotal(lines: { side: "Dr" | "Cr"; amount: bigint }[], side: "Dr" | "Cr"): bigint {
  return lines.filter((line) => line.side === side).reduce((sum, line) => sum + line.amount, 0n);
}
