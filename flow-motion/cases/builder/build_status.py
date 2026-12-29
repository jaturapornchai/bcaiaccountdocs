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


NOT_A_DOC = re.compile(r"^$|^MS-")  # a register is not a document
CHECK = re.compile(r"^(ตรวจสอบ|เทียบ)")  # the last step of the animated scenes
BASE = re.compile(r"\s*\([^()]*\)$")  # "SI-018 (โหมดเตือน)" is still SI-018


def load_links(steps_of, states):
    """The document flow of every example: which document came from which.

    Pulls and cancellations come from doc_status.tsv, the rest from doc_links.tsv. One box per document,
    so later steps on the same number stay in its box. Returns example id -> list of documents; `from`
    holds positions in that list."""
    said = {}
    for line in (HERE / "doc_links.tsv").read_text(encoding="utf-8").splitlines():
        if line.strip() and not line.startswith("#"):
            ex, _, text = line.partition("\t")
            need(ex in steps_of and ex not in said, f"doc_links.tsv: unknown or repeated example {ex}")
            said[ex] = [] if text == "-" else [part.strip() for part in text.split(";")]
    made = {}
    for ex, steps in steps_of.items():
        parents, blocked, drops = {}, set(), []
        for part in said.get(ex, []):
            m = re.fullmatch(r"(\d+) (<|x|drop)(?: (.+))?", part)
            need(m and 0 < int(m[1]) <= len(steps), f"doc_links.tsv: {ex}: {part!r}")
            step, word, names = int(m[1]), m[2], [n.strip() for n in (m[3] or "").split(" + ") if n.strip()]
            if word == "drop":
                drops.append((step, names[0]))
                continue
            parents.setdefault(step, []).extend(int(n) if n.isdigit() else n for n in names)
            if word == "x":
                blocked.add(step)
        docs, at_step, by_no = [], {}, {}

        def add(no, name, step):
            docs.append({"doc": no, "name": name, "steps": [step] if step else [], "from": []})
            return len(docs) - 1

        # the animated scenes have documents without numbers; other examples without a number have no document at all
        scene = not any(no for no, _ in steps) and (ex in states or ex in said)
        for step, (no, name) in enumerate(steps, 1):
            if CHECK.match(name) if scene else NOT_A_DOC.match(no):
                continue
            base = BASE.sub("", no)
            if step in blocked or not base or base not in by_no:
                at_step[step] = add(no if step in blocked else base, name, step)
                if step in blocked:
                    docs[-1]["blocked"] = True
                elif base:
                    by_no[base] = at_step[step]
            else:
                at_step[step] = by_no[base]
                docs[by_no[base]]["steps"].append(step)
        links = states[ex]["links"] if ex in states else []
        where, approved = {}, {}  # document as doc_status.tsv names it -> its box, the box of its approval

        def box(no):
            """The box of a document, or a new one for a document that was there before the story."""
            if isinstance(no, int):
                need(no in at_step, f"doc_links.tsv: {ex}: step {no} is not a document")
                return at_step[no]
            if no not in where:
                where[no] = by_no[no] if no in by_no else add("", no, 0)
            return where[no]

        def join(step, target, undo=False):
            own = at_step.get(step)
            if own is None or own == target or any(f["at"] == target for f in docs[own]["from"]):
                return
            need(not docs[target]["steps"] or docs[target]["steps"][0] < step, f"{ex}: step {step} refers to a later document")
            docs[own]["from"].append({"at": target, "step": step, **({"undo": True} if undo else {})})

        for step in range(1, len(steps) + 1):
            link = links[step] if step < len(links) else {"from": [], "on": [], "made": []}
            for no in link["made"]:
                if step in at_step:
                    where[no] = at_step[step]
                    if scene:
                        docs[at_step[step]]["name"] = no  # "ขอซื้อ" issues ใบเสนอซื้อ
            undo = "ยกเลิก" in steps[step - 1][1]
            for no in link["from"]:
                join(step, approved.get(no, box(no)))
            for no in link["on"]:
                join(step, box(no), undo)
                state = next(d for d in states[ex]["rows"][step] if (d["doc"] or d["name"]) == no)
                if state.get("approval", "").startswith(APPROVAL["ok"]) and not undo and step in at_step:
                    approved[no] = at_step[step]
            for parent in parents.get(step, []):
                join(step, box(parent), undo)
        for step, name in drops:
            gone = [f for f in docs[at_step[step]]["from"] if f["at"] == where.get(name)]
            need(gone, f"doc_links.tsv: {ex}: {name} is not in the document of step {step}")
            gone[0]["until"] = step
        lone = [d for d in docs if d["steps"] and d["steps"][0] > min(at_step) and not d["from"]]
        need(ex in said or not lone, f"doc_links.tsv: {ex}: say where {[d['doc'] or d['name'] for d in lone]} come from, or -")
        made[ex] = docs
    return made
