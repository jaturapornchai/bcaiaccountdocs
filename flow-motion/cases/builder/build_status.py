"""Where every document of an example stands after each step, worked out from doc_status.tsv.

The file only says what happens to a document (issued, pulled, cancelled ...). The status, the quantity left
and the links between documents are computed here, so a status can never contradict the steps."""
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
FREE, PART, FULL, TRIMMED, VOID = "ยังไม่ถูกใช้", "ดึงไปบางส่วน", "ดึงไปใช้แล้วทั้งหมด", "ยกเลิกบางส่วน", "ยกเลิก"
APPROVAL = {"wait": "รออนุมัติ", "ok": "อนุมัติแล้ว", "no": "ไม่อนุมัติ"}


class StatusError(ValueError):
    pass


def need(cond, msg):
    if not cond:
        raise StatusError(f"doc_status.tsv: {msg}")


def short(name):
    """ทยอยรับ: ตั้งหนี้จากการรับสินค้า (ซื้อเชื่อ) -> ตั้งหนี้จากการรับสินค้า"""
    return re.sub(r"\s*\([^()]*\)|^ท(ะ)?ยอยรับ:\s*|\s*งวดที่ \d+$", "", name).split("/")[0].strip()


class Doc:
    def __init__(self, no, name, qty):
        self.no, self.name, self.qty = no, name, qty
        self.used, self.cut, self.void, self.approval, self.approved = 0, 0, False, "", None

    left = property(lambda self: self.size - self.used - self.cut)
    size = property(lambda self: self.qty or 1)

    def status(self):
        if self.void or (not self.used and self.cut and self.left <= 0):
            return VOID
        if self.used:
            return PART if self.left > 0 else FULL
        return TRIMMED if self.cut else FREE

    def show(self, changed):
        status, out = self.status(), {"doc": self.no, "name": self.name, "changed": changed}
        out["status"] = status
        if self.qty and status in (PART, TRIMMED):
            out["left"] = f"เหลือ {self.left:g} จาก {self.qty:g}"
        if self.approval and status != VOID:
            part = self.approval == "ok" and self.approved is not None and self.approved < self.qty
            out["approval"] = APPROVAL[self.approval] + (f" {self.approved:g} จาก {self.qty:g}" if part else "")
        return out


def load(steps_of):
    """steps_of: example id -> [(document number, document name)] in order. Returns example id -> one list per position (0 = before the first step)."""
    plan = {}
    for line in (HERE / "doc_status.tsv").read_text(encoding="utf-8").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        ex, step, ops = line.split("\t")
        need(ex in steps_of, f"unknown example {ex}")
        need(int(step) not in plan.setdefault(ex, {}), f"{ex} step {step} is listed twice")
        plan[ex][int(step)] = [op.split() for op in ops.split(";")]
    made = {}
    for ex, steps in plan.items():
        known = {}
        for no, name in steps_of[ex]:
            known.setdefault(no, short(name))
        scene = not any(no for no, _ in steps_of[ex])
        docs, rows, links = {}, [], []
        need(max(steps) <= len(steps_of[ex]), f"{ex}: more steps than the example has")
        for at in range(len(steps_of[ex]) + 1):
            touched, pulled, target, fresh = set(), [], [], []
            own = steps_of[ex][at - 1][0] if at else ""
            for op, no, *amount in steps.get(at, []):
                where = f"{ex} step {at} {op} {no}"
                no = no.replace("_", " ")
                some = amount == ["some"]
                value = None if not amount or some else float(amount[0])
                if op == "new" or (op == "cancel" and no not in docs):
                    need(no not in docs, f"{where}: already issued")
                    need(scene or at == 0 or no in known, f"{where}: no such document in the example")
                    need(scene or at == 0 or op == "cancel" or no == own, f"{where}: this step issues {own}")
                    if op == "new":
                        fresh.append(no)
                    docs[no] = Doc(no if no in known else "", known.get(no, no), value)
                doc = docs.get(no)
                need(doc, f"{where}: not issued yet")
                touched.add(no)
                if op == "use":
                    need(doc.status() not in (VOID, FULL), f"{where}: nothing left to pull")
                    need(doc.approval != "no", f"{where}: a refused document cannot be pulled")
                    doc.used += 0.5 if some else value if value is not None else doc.left
                    pulled.append(no)
                elif op == "back":
                    need(doc.used, f"{where}: it was not pulled")
                    doc.used -= value if value is not None else doc.used
                elif op == "cut":
                    need(value and value <= doc.left, f"{where}: more than what is left")
                    doc.cut += value
                    target.append(no)
                elif op == "cancel":
                    need(not doc.used, f"{where}: still pulled by another document, cancel that one first")
                    doc.void = True
                    target.append(no)
                elif op in APPROVAL:
                    doc.approval, doc.approved = op, value
                    if op != "wait":
                        target.append(no)
                else:
                    need(op == "new", f"{where}: unknown word")
            rows.append([d.show(no in touched) for no, d in docs.items()])
            links.append({"from": pulled, "on": target, "made": fresh})
        made[ex] = {"rows": rows, "links": links}
    return made


def load_costs(steps_of):
    """stock_costs.tsv: example id -> step -> what the stock card says when no balance or entry of that step shows it."""
    made = {}
    for line in (HERE / "stock_costs.tsv").read_text(encoding="utf-8").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        ex, step, side, count, unit, why = line.split("\t")
        need(ex in steps_of and 0 < int(step) <= len(steps_of[ex]), f"stock_costs.tsv: unknown step {ex} {step}")
        need(side in ("in", "out", "open", "post") and why, f"stock_costs.tsv: {ex} {step}")
        need(step not in made.setdefault(ex, {}), f"stock_costs.tsv: {ex} step {step} is listed twice")
        made[ex][step] = {"side": side, "count": count, "unit": unit, "why": why}
    return made
