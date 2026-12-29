import type { DocState } from "../lib/chart.ts";

export function StatusPill({ item }: { item: DocState }) {
  return <em className="doc-status" data-status={item.status}>{item.status}{item.left ? ` ${item.left}` : ""}</em>;
}

/** สถานะของเอกสารทุกใบหลังจบขั้นนี้ ใบที่เปลี่ยนในขั้นนี้มีกรอบเข้ม */
export function DocStates({ items }: { items: DocState[] }) {
  if (!items.length) return null;
  return (
    <section className="doc-states">
      <h2>สถานะเอกสาร <a href="../flow/options.html#status">แต่ละสถานะคืออะไร</a></h2>
      <ul>
        {items.map((item) => (
          <li key={item.doc + item.name} data-changed={item.changed}>
            <b>{item.name}</b> {item.doc && <small>{item.doc}</small>}
            <StatusPill item={item} />
            {item.approval && <em className="doc-status" data-status={item.approval.split(" ")[0]}>{item.approval}</em>}
          </li>
        ))}
      </ul>
    </section>
  );
}
