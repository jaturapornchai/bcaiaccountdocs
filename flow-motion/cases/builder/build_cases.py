"""Build the 14 one-block-per-case system pages and the menu page.

Usage:  python -X utf8 -I -B build_cases.py [--out DIR]
        Without --out it writes into the repo: flow/cases-*.html, flow/usecases.html (menu) and the
        marked link blocks in flow/index.html and index.html. With --out it writes the 15 flow pages
        into DIR only. Safe to run again.

Examples:  <this folder>/cases-purchase.json and <this folder>/cases/<name>.json
Cards:     <this folder>/cards.html (line, kind, origin, links, tax notes, top 20)
Titles:    the data title; <this folder>/case_titles.tsv for a case with more than one example
Numbering: <this folder>/mapping.md section 6 (source id -> case id)

Every value is either rendered or checked. Anything the generator does not understand stops the
run with a message; nothing is dropped silently.
"""
import hashlib
import html
import json
import re
import sys
from collections import Counter
from decimal import Decimal
from html.parser import HTMLParser
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import build_options  # noqa: E402
import build_todo  # noqa: E402
import build_status  # noqa: E402
from owner_cases import DROPPED, OWNER  # noqa: E402
from vat_types import GLOSS, Problem, Variants  # noqa: E402
REPO = HERE.parents[2]  # flow-motion/cases/builder -> repo
MAPPING = HERE / "mapping.md"
TEXTS = HERE / "case_texts.txt"  # the "when" sentences and the open questions, editable
ROW_NOTES = HERE / "row_notes.tsv"  # which accounting notes a table row shows
SNAPSHOT = HERE / "cards.html"  # the cards as they were before the merge
FACTS = HERE / "step_facts.tsv"  # one short line per step: what the document says
ACTS = HERE / "choice_acts.tsv"  # what each step does, in words that hold for every value of the switch
TITLES = HERE / "case_titles.tsv"
# Top-20 reasons of the old list that described behaviour the guides do not allow
TOP_REASON = {
    "sa-05": "มีข้อวินิจฉัยกรมสรรพากรหลายฉบับและเอกสารหลายค่าย ผู้ใช้สับสนบ่อยระหว่างมัดจำ “สินค้า” กับ “บริการ” เสี่ยงออกใบกำกับภาษีผิดงวด",
    "tx-09": "ถูกถามซ้ำในหลายเว็บบัญชีและเอกสารของโปรแกรมบัญชี เพราะเลขที่และยอดต้องตรงกับใบแนบ ภ.ง.ด. ที่ยื่นแล้ว",
    "tx-06": "ใบกำกับภาษีที่ออกและยื่นแล้วแก้ตัวเลขทับไม่ได้ ต้องออกใบลดหนี้ หรือยกเลิกแล้วออกฉบับใหม่แทน หากทำผิดยอดบัญชีจะไม่ตรงกับแบบภาษี",
    "bk-03": "ต้องเลือกว่าจะฝากซ้ำ เปลี่ยนเช็ค ตั้งหนี้ใหม่ หรือตัดขาดสิทธิ์ และระวังเรื่องภาษีขายที่เกิดขึ้นแล้ว",
}
# Asked by real users and since covered by the guides
# Cases added after the list page was frozen, from the owner's own rule and guides
ADDED = {"OWNER:IC-18": "ic-18", "USER:PU-30A": "pu-30", "USER:PU-30B": "pu-30", "USER:SA-26A": "sa-26", "USER:SA-26B": "sa-26",
         **{f"USER:PU-31{k}": "pu-31" for k in "ABCD"}, **{f"USER:PU-32{k}": "pu-32" for k in "AB"}, **{f"USER:SA-27{k}": "sa-27" for k in "ABCD"},
         **{f"USER:IC-19{k}": "ic-19" for k in "ABCD"}, **{f"USER:IC-20{k}": "ic-20" for k in "AB"}, **{f"USER:ST-13{k}": "st-13" for k in "AB"}, "USER:TX-11": "tx-11", "USER:PU-33": "pu-33", "USER:PU-34": "pu-34",
         # one flow with an option off and on
         "USER:PU-35A": "pu-35", "USER:PU-35B": "pu-35", "USER:SA-28A": "sa-28", "USER:SA-28B": "sa-28", "USER:SA-29A": "sa-29", "USER:SA-29B": "sa-29", "USER:SA-30A": "sa-30", "USER:SA-30B": "sa-30", "USER:SA-31A": "sa-31", "USER:SA-31B": "sa-31", "USER:AR-11A": "ar-11", "USER:AR-11B": "ar-11", "USER:IC-21A": "ic-21", "USER:IC-21B": "ic-21"}
ADDED_KIND = {"ic-18": "return-adjust", **dict.fromkeys(("pu-30", "sa-26", "pu-35", "sa-28", "sa-29", "sa-30", "sa-31", "ic-21", "ar-11", "pu-31", "pu-32", "sa-27", "ic-19", "ic-20", "st-13"), "option"), "tx-11": "problem", "pu-33": "problem", "pu-34": "partial"}
# Cases whose examples are one setting tried in turn: the animation shows a switch with these words instead of 1, 2, 3
VAT_TYPES = ("ประเภทภาษี", ("แยกนอก", "รวมใน", "ภาษีศูนย์", "ไม่กระทบภาษี"))
CHOICES = {"pu-31": VAT_TYPES, "sa-27": VAT_TYPES, "ic-19": VAT_TYPES,
           "pu-32": ("ทศนิยมราคา", ("2 ตำแหน่ง", "4 ตำแหน่ง")), "ic-20": ("ทศนิยมมูลค่าสินค้า", ("2 ตำแหน่ง", "4 ตำแหน่ง")),
           "st-13": ("ทศนิยมจำนวนสินค้า", ("2 ตำแหน่ง", "4 ตำแหน่ง"))}
# Examples added to a case that was already on the list, from the user's answers
MORE_EXAMPLES = {"USER:PU-09B": "pu-09",
                 "USER:PU-01B": "pu-01", "USER:PU-04B": "pu-04", "USER:PU-03B": "pu-03", "USER:PU-15B": "pu-15", "USER:PU-19B": "pu-19", "USER:PU-26B": "pu-26", "USER:PU-26C": "pu-26", "USER:AP-02B": "ap-02", "USER:TX-05B": "tx-05", "USER:SA-01B": "sa-01", "USER:SA-03B": "sa-03", "USER:SA-13C": "sa-13", "USER:SA-13D": "sa-13", "USER:SA-14B": "sa-14", "USER:SA-16B": "sa-16", "USER:SA-18B": "sa-18", "USER:SA-19B": "sa-19", "USER:SA-22B": "sa-22", "USER:SA-24B": "sa-24", "USER:POS-01B": "pos-01", "USER:POS-03B": "pos-03", "USER:POS-07B": "pos-07", "USER:POS-08B": "pos-08", "USER:AR-10B": "ar-10", "USER:IC-01B": "ic-01", "USER:IC-03B": "ic-03", "USER:IC-07C": "ic-07", "USER:IC-08B": "ic-08", "USER:IC-08C": "ic-08", "USER:IC-13B": "ic-13", "USER:IC-14B": "ic-14", "USER:GL-01B": "gl-01", "USER:GL-07B": "gl-07", "USER:CL-02B": "cl-02", "USER:ST-04C": "st-04"}
NOW_COVERED = ("pu-27", "ar-09", "gl-08", "gl-10", "cl-05")
# A tax note pointing at a manual that is not one of the guides
NOT_HIS = "; รายละเอียดการใช้งานเฉพาะร้านค้าดูได้จากคู่มือระบบ POS"
# A note saying that this method posts nothing from the document
PERIODIC_SILENT = re.compile(r"แบบสิ้นงวด[^·]{0,40}ไม่(?:ลง|ปรับ)บัญชี")
NS = "ไม่ระบุ"
NOT_YET = "ยังไม่ระบุ"
NO_DOC = "ตั้งค่า / ตรวจสอบ"  # a step with an empty doc_no has no document behind it

# id prefix on the list page: page name
LINES = {
    "pu": "purchase", "sa": "sales", "pos": "pos", "ic": "inventory", "pd": "production",
    "ap": "ap", "ar": "ar", "cs": "cash", "bk": "bank", "gl": "gl", "tx": "tax",
    "fa": "asset", "cl": "closing", "st": "setup",
}
# Home-page grouping of the 14 links
# Home page: what the owner of the manual has for each system, kept apart from our cases
OWNER_LINKS = {
    "pu": [("flow-motion/#purchase", "อนิเมชั่นภาพรวม 5 แบบ มีเสียง"), ("flow/po.html", "ขั้นตอนจัดซื้อและรับสินค้า")],
    "sa": [("flow-motion/#sales", "อนิเมชั่นภาพรวม 5 แบบ มีเสียง"), ("flow/so.html", "ขั้นตอนขายและยอดค้าง")],
    "ic": [("flow/inventory.html", "ขั้นตอนคลังสินค้า รับผลิต เบิก โอน"), ("inventory/stock-balances.html", "ยอดสต็อก ค้างรับ ค้างจอง ค้างส่ง"),
           ("inventory/stock.html", "หน่วยนับและหน่วยคู่ขนาน"), ("flow/inventory.html#warehouse-example", "ตัวอย่าง 3 คลัง"),
           ("flow/inventory.html#warehouse-eight", "ตัวอย่าง 8 คลัง")],
    "gl": [("accounting/branch-accounting.html#branch-options", "สำนักงานใหญ่กับ 3 สาขา"),
           ("accounting/branch-accounting.html#branch-96", "ฝึกลงบัญชีสาขา 96 กรณี"),
           ("accounting/branch-accounting.html#branch", "ลงบัญชีสาขาเมื่อใช้คลังร่วมกัน"), ("accounting/budget.html", "คุมงบประมาณ")],
    "cl": [("accounting/periodclose.html", "ประมวลผล GL และปิดบัญชี")],
}
# Kind keys and wording are the list page's own
KINDS = {
    "normal": "ปกติ",
    "partial": "บางส่วน / ทยอย",
    "return-adjust": "คืน / ปรับยอด",
    "cancel": "ยกเลิก",
    "problem": "ปัญหา / ข้อยกเว้น",
    "option": "ตัวเลือก / ตั้งค่า",
}

WEB_ONLY = False  # set per case: decides what "the source" is called in reader text


def say(text):
    """Wording applied at display time only; the data files stay as they are."""
    text = text.replace("ทะยอย", "ทยอย").replace("คลังความรู้หลัก", "ข้อมูลอ้างอิง")
    for old, new in (("จากแหล่งข้อมูลออนไลน์", "จากเว็บ"),
                     ("แนวทางจากแหล่งข้อมูลภายนอก", "แนวทางจากเว็บ"),
                     ("แหล่งข้อมูลออนไลน์", "ข้อมูลจากเว็บ"),
                     ("แหล่งข้อมูลจากเว็บ", "ข้อมูลจากเว็บ"),
                     ("แหล่งข้อมูลขัดกัน", "ข้อมูลอ้างอิงขัดกัน")):
        text = text.replace(old, new)
    return text.replace("แหล่งข้อมูล", "ข้อมูลจากเว็บ" if WEB_ONLY else "ข้อมูลอ้างอิง")


STRAY = set()  # texts in which a bracket without a partner was removed (reported)


def unstray(text):
    """Remove a ')' that closes nothing."""
    out, depth = [], 0
    for ch in text:
        if ch == "(":
            depth += 1
        elif ch == ")":
            if not depth:
                STRAY.add(text)
                continue
            depth -= 1
        out.append(ch)
    return "".join(out)


COMMON_KEYS = {"src_ids", "title", "story", "steps", "entries", "expect", "pitfalls", "unknown"}
STEP_BASE = {"no", "date", "doc_no", "doc_name", "detail"}
OLD_STEP_KEYS = STEP_BASE | {"stock_in", "stock_out", "stock_balance", "debt_add", "debt_less",
                             "debt_balance", "money_in", "money_out", "vat", "on_order_balance"}
LINE_KEYS = {"account", "periodic_dr", "periodic_cr", "perpetual_dr", "perpetual_cr"}
BANNED = re.compile(r"\bSML|trans_flag|calc_flag|menu_\w+|\b[a-z]+_[a-z_]+\b|\.md\b|\.cs\b")


class DataError(Exception):
    pass


def need(cond, where, msg):
    if not cond:
        raise DataError(f"{where}: {msg}")


def esc(text, where="text"):
    need(isinstance(text, str), where, f"expected text, got {text!r}")
    text = say(text)
    m = BANNED.search(text)
    need(not m, where, f"text a reader must not see: {m.group(0) if m else ''!r} in {text[:80]!r}")
    return html.escape(text, quote=True)


def is_num(v):
    return isinstance(v, Decimal)


def check_value(v, where):
    need(v is None or v == NS or is_num(v), where, f"bad value {v!r}")
    return v


def fmt(v, money, signed=False):
    """Money: two decimals (more only if the data has more). Quantity: no needless zeros."""
    if v is None:
        return '<span class="fc-none">–</span>'
    if v == NS:
        return f'<span class="fc-ns">{NOT_YET}</span>'
    places = max(0, -v.normalize().as_tuple().exponent)
    if money:
        places = max(2, places)
    s = f"{v:,.{places}f}"
    if signed and v > 0:
        s = "+" + s
    return s


def fmt_date(d, where):
    if d == NS:
        return NOT_YET
    m = re.fullmatch(r"(\d{4})-(\d{2})-(\d{2})", d)
    if m:  # ISO date in the purchasing file, shown in year 70 like every other page
        y, mo, day = map(int, m.groups())
        need(y == 2026, where, f"ISO date outside the purchasing example year: {d!r}")
        return f"{day}/{mo}/70"
    if not re.search(r"\d", d):  # a relative time written in words
        return esc(d, where)
    need(re.fullmatch(r"\d{1,2}/\d{1,2}/\d{2}( \d{1,2}:\d{2})?", d), where, f"unknown date style {d!r}")
    return d


def is_money(key, label, where):
    """Money prints two decimals, quantities print no needless zeros."""
    if re.search(r"บาท|มูลค่า|ดอลลาร์", label):
        return True
    if "(" in label:  # a unit in brackets that is not a currency
        return False
    if re.search(r"จำนวน|^(ใบ|บัญชีที่|เอกสาร|เลข|สินทรัพย์ใน|สินทรัพย์ที่)", label):
        return False
    if re.search(r"ลูกหนี้|เจ้าหนี้|เงิน|ภาษี|รายได้|ค่า|ทุน|กำไร|ยอด|บัญชี|ผลต่าง|ประกันสังคม|สะสม|เบี้ย|สินทรัพย์", label):
        return True
    raise DataError(f"{where}: cannot tell whether measure {key!r} ({label!r}) is money or a quantity")


def column_words(money, key, label):
    if not money and "(แห่ง)" not in label and (re.search(r"stock|qty", key) or re.search(r"สต็อก|คลัง|ล็อต|สินค้า|ของ", label)):
        return "เข้า", "ออก"
    if money and (re.search(r"cash|bank|money", key) or re.search(r"เงินสด|ฝากธนาคาร", label)):
        return "รับ", "จ่าย"
    return "เพิ่ม", "ลด"


# ---------------------------------------------------------------- normalising

def measure(key, label, money, words, opening, rows, note=""):
    """rows: one (in, out, balance) per step."""
    cols = []
    if any(r[0] is not None or r[1] is not None for r in rows):
        cols = [("in", words[0]), ("out", words[1])]
    cols.append(("balance", "คงเหลือ"))
    return {"key": key, "label": label, "money": money, "cols": cols, "opening": opening,
            "rows": rows, "note": note, "single": False}


def measures_old(c, where):
    opening = c["opening"]
    need(set(opening) == {"stock_qty", "stock_value", "payable", "money", "on_order"}, where,
         f"unexpected opening keys {sorted(opening)}")
    for k, v in opening.items():
        check_value(v, f"{where} opening {k}")
    steps = c["steps"]
    for s in steps:
        need(set(s) == OLD_STEP_KEYS, where, f"step {s.get('no')}: unexpected keys {sorted(set(s) ^ OLD_STEP_KEYS)}")
        for k in OLD_STEP_KEYS - STEP_BASE:
            check_value(s[k], f"{where} step {s['no']} {k}")

    def chain(start, rows, name):
        """Check given balances; compute them when the data has none (money)."""
        bal, out = start, []
        for s, (i, o, z) in zip(steps, rows):
            if NS in (i, o) or bal == NS:
                z2 = z if is_num(z) else NS
            elif bal is None:
                z2 = z
            else:
                z2 = bal + (i or 0) - (o or 0)
                need(z is None or z == NS or z == z2, where,
                     f"step {s['no']} {name}: balance {z} but documents give {z2}")
                if z == NS:
                    z2 = NS
            out.append((i, o, z2))
            bal = z2
        return out

    found = []
    stock = [(s["stock_in"], s["stock_out"], s["stock_balance"]) for s in steps]
    if any(i is not None or o is not None or b not in (None, 0) for i, o, b in stock) or opening["stock_qty"]:
        note = f"มูลค่าสินค้ายกมา {fmt(opening['stock_value'], True)} บาท" if opening["stock_value"] else ""
        found.append(measure("stock", "สต็อก (จำนวน)", False, ("เข้า", "ออก"), opening["stock_qty"],
                             chain(opening["stock_qty"], stock, "stock"), note))
    else:
        need(not opening["stock_value"], where, "stock value without stock")

    orders = [(None, None, s["on_order_balance"]) for s in steps]
    if any(b not in (None, 0) for _, _, b in orders) or opening["on_order"]:
        found.append(measure("on_order", "ค้างรับจากใบสั่งซื้อ (จำนวน)", False, ("", ""),
                             opening["on_order"], orders))

    debt = [(s["debt_add"], s["debt_less"], s["debt_balance"]) for s in steps]
    if any(i is not None or o is not None or b not in (None, 0) for i, o, b in debt) or opening["payable"]:
        found.append(measure("payable", "เจ้าหนี้ (บาท)", True, ("เพิ่ม", "ลด"), opening["payable"],
                             chain(opening["payable"], debt, "payable")))

    money = [(s["money_in"], s["money_out"], None) for s in steps]
    if any(i is not None or o is not None for i, o, _ in money):
        found.append(measure("money", "เงินสด / ธนาคาร (บาท)", True, ("รับ", "จ่าย"), opening["money"],
                             chain(opening["money"], money, "money")))

    if any(s["vat"] is not None for s in steps):
        found.append({"key": "vat", "label": "ภาษีซื้อ (บาท)", "money": True, "single": True,
                      "cols": [("amount", "เพิ่ม (+) / ลด (−)")], "opening": None, "note": "",
                      "rows": [(s["vat"],) for s in steps]})
    return found


def measures_new(c, where):
    steps = c["steps"]
    keys = [m["key"] for m in c["measures"]]
    need(len(keys) == len(set(keys)), where, "measure declared twice")
    for s in steps:
        need(set(s) - STEP_BASE <= {"moves"} and STEP_BASE <= set(s), where,
             f"step {s.get('no')}: unexpected or missing keys {sorted(set(s))}")
        extra = set(s.get("moves") or {}) - set(keys)
        need(not extra, where, f"step {s['no']}: undeclared measure {sorted(extra)}")
    found = []
    for m in c["measures"]:
        need(set(m) <= {"key", "label", "opening"} and {"key", "label"} <= set(m), where, f"bad measure {m}")
        key, label = m["key"], m["label"]
        opening = check_value(m.get("opening"), f"{where} {key} opening")
        yes_no = re.search(r"\s*\(\s*1\s*=\s*(ได้|เปิด)\s*\)", label)
        money = False if yes_no else is_money(key, label, where)
        bal, rows = opening, []
        for s in steps:
            mv = (s.get("moves") or {}).get(key)
            if mv is None:
                rows.append((None, None, bal))
                continue
            w = f"{where} step {s['no']} {key}"
            need(set(mv) <= {"in", "out", "balance"}, w, f"unexpected keys {sorted(mv)}")
            i, o, z = (check_value(mv.get(k), w) for k in ("in", "out", "balance"))
            if opening is None:  # no starting figure: balances are stated, not a running sum
                bal = z
            elif NS in (i, o) or bal == NS:
                bal = z if is_num(z) else NS
            elif bal is None:
                bal = z
            else:
                want = bal + (i or 0) - (o or 0)
                need(z == want or z == NS or z is None, w, f"balance {z} but documents give {want}")
                bal = z if z == NS else want
            rows.append((i, o, bal))
        if yes_no:
            on = yes_no[1]
            words = {Decimal(1): on, Decimal(0): "ไม่" + on}
            balances = [r[2] for r in rows]
            need(all(v is None or v == NS or v in words for v in balances + [opening]), where,
                 f"{key}: yes/no measure with a value other than 0 or 1")
            found.append({"key": key, "label": label[:yes_no.start()], "money": False, "single": True,
                          "words": words, "cols": [("state", "สถานะ")], "opening": opening,
                          "rows": rows, "note": ""})
            continue
        found.append(measure(key, label, money, column_words(money, key, label), opening, rows))
    return found


def normalise(raw, number, kind):
    where = f"{number} {raw.get('src_ids')}"
    old = "opening" in raw
    keys = COMMON_KEYS | ({"opening"} if old else {"kind", "measures"})
    need(set(raw) == keys, where, f"unexpected or missing keys: {sorted(set(raw) ^ keys)}")
    need(raw["steps"], where, "no steps")
    need(kind in KINDS, where, f"unknown kind on the list page {kind!r}")
    where = number
    for s in raw["steps"]:
        need(STEP_BASE <= set(s), where, "step without the basic fields")
    measures = measures_old(raw, where) if old else measures_new(raw, where)

    docs = [s["doc_no"] for s in raw["steps"]]
    entries = {}
    for e in raw["entries"]:
        need(set(e) == {"doc_no", "note", "lines"}, where, f"unexpected entry keys {sorted(e)}")
        need(e["doc_no"] in docs, where, f"entry for unknown document {e['doc_no']}")
        need(e["lines"] or e["note"], where, f"{e['doc_no']}: no lines and no note")
        for line in e["lines"]:
            need(set(line) == LINE_KEYS, where, f"{e['doc_no']}: unexpected line keys {sorted(line)}")
            for k in LINE_KEYS - {"account"}:
                check_value(line[k], f"{where} {e['doc_no']} {k}")
        for w in ("periodic", "perpetual"):
            dr = [ln[w + "_dr"] for ln in e["lines"]]
            cr = [ln[w + "_cr"] for ln in e["lines"]]
            if NS not in dr + cr:
                need(sum(x or 0 for x in dr) == sum(x or 0 for x in cr), where,
                     f"{e['doc_no']} {w}: debit and credit differ")
        entries.setdefault(e["doc_no"], []).append(e)
    missing = [d for d in docs if d and d not in entries]  # no record needed without a document
    need(not missing, where, f"documents with no entry record: {missing}")
    return {"anchor": number, "number": number, "kind": kind, "measures": measures,
            "entries": entries, "raw": raw, "web": all(i.startswith("WEB:") for i in raw["src_ids"])}


# ---------------------------------------------------------------- the case cards (frozen snapshot)

class Node:
    def __init__(self, tag, attrs):
        self.tag, self.attrs, self.kids = tag, dict(attrs), []

    @property
    def cls(self):
        return (self.attrs.get("class") or "").split()

    def els(self):
        return [k for k in self.kids if isinstance(k, Node)]

    def walk(self):
        yield self
        for k in self.els():
            yield from k.walk()

    def find(self, cls):
        return [n for n in self.walk() if cls in n.cls]

    def text(self):
        return " ".join("".join(k if isinstance(k, str) else k.text() for k in self.kids).split())


class Tree(HTMLParser):
    VOID = {"br", "img", "meta", "link", "input", "hr"}

    def __init__(self, source):
        super().__init__()
        self.root = Node("root", [])
        self.stack = [self.root]
        self.feed(source)

    def handle_starttag(self, tag, attrs):
        node = Node(tag, attrs)
        self.stack[-1].kids.append(node)
        if tag not in self.VOID:
            self.stack.append(node)

    def handle_endtag(self, tag):
        need(self.stack.pop().tag == tag, "snapshot", f"badly nested </{tag}>")

    def handle_data(self, data):
        self.stack[-1].kids.append(data)


CARD_PARTS = {"fuc-card-head", "fuc-card-body", "fuc-main-col", "fuc-side-col", "fuc-block", "fuc-mistake",
              "fuc-extras", "fuc-sys-note", "fuc-cross-note", "fuc-tax-notes", "fuc-sources", "fuc-block-label", "fuc-impacts"}


def only(node, cls, where):
    found = node.find(cls)
    need(len(found) == 1, where, f"expected one .{cls}, found {len(found)}")
    return found[0]


def read_card(node):
    where = node.attrs["id"]
    card = {"id": where, "line": node.attrs["data-line"], "kind": node.attrs["data-kind"],
            "origin": node.attrs["data-origin"], "title": only(node, "fuc-card-title", where).text(),
            "origin_label": only(node, f"fuc-badge-origin-{node.attrs['data-origin']}", where).text(),
            "situation": [], "docs": [], "mistake": [], "cross": [], "system": [], "extras": [],
            "impacts": [], "tax": [], "links": [], "top": None}
    body = only(node, "fuc-card-body", where)
    main, side = only(body, "fuc-main-col", where), only(body, "fuc-side-col", where)
    for block in main.els() + side.els():
        cls = block.cls[0] if block.cls else block.tag
        need(cls in CARD_PARTS, where, f"unknown part of a card: {cls}")
        if cls == "fuc-block" and block.find("fuc-docs"):
            for group in block.find("fuc-doc-group"):
                label, chain = "", []
                for part in group.els():
                    if "fuc-doc-group-lbl" in part.cls:
                        label = part.text()
                    elif "fuc-doc-sep" in part.cls:  # "or" between two chains
                        chain.append(("fuc-doc-arrow", part.text()))
                    else:
                        need("fuc-doc-chain" in part.cls, where, f"unknown document part {part.cls}")
                        for item in part.els():
                            need(item.cls[0] in ("fuc-doc-pill", "fuc-doc-arrow", "fuc-doc-sep"), where,
                                 f"unknown document item {item.cls}")
                            chain.append((item.cls[0], item.text()))
                card["docs"].append((label, chain))
            need(card["docs"], where, "documents block without a chain")
        elif cls == "fuc-block":
            card["situation"] += [p for t in block.find("fuc-text") for p in t.text().split(" · ")]
        elif cls == "fuc-mistake":
            for p in block.els():
                if "fuc-block-label" in p.cls:
                    continue
                kind = {"fuc-text": "mistake", "fuc-cross-note": "cross", "fuc-sys-note": "system"}.get(p.cls[0])
                need(kind, where, f"unknown note {p.cls}")
                card[kind] += p.text().split(" · ") if kind == "mistake" else [p.text()]
        elif cls in ("fuc-sys-note", "fuc-cross-note"):
            card["system" if cls == "fuc-sys-note" else "cross"].append(block.text())
        elif cls == "fuc-extras":
            card["extras"] += [n.text() for n in block.walk() if n.tag == "li"]
        elif cls == "fuc-tax-notes":
            card["tax"] += [p.text() for p in block.els()]
        elif cls == "fuc-sources":
            for a in (n for n in block.walk() if n.tag == "a"):
                card["links"].append((a.attrs["href"], a.text()))
        elif cls == "fuc-impacts":
            for row in block.els():
                dt, dd = row.els()
                card["impacts"].append((dt.text(), unstray(dd.text())))  # whole value, before splitting
        else:
            need(cls == "fuc-block-label", where, f"unexpected {cls}")
    need(card["situation"] and len(card["impacts"]) == 5, where, "card without situation or results")
    return card


def load_cards():
    """Cards, line names and the most-asked list, from the copy taken before the merge."""
    text = clean_list(read(SNAPSHOT))
    tree = Tree(text).root
    cards = {n.attrs["id"]: read_card(n) for n in tree.walk() if n.tag == "article" and "fuc-card" in n.cls}
    names = {p: html.unescape(n.strip()) for p, n in re.findall(
        r'<h2 id="line-([a-z]+)-heading"><span class="fuc-sec-num">\d+</span>(.*?)</h2>', text)}
    need(cards and set(names) == set(LINES), "snapshot", "cannot read the cards or line names")
    both = next(c["origin_label"] for c in cards.values() if c["origin"] == "both")
    for cid in NOW_COVERED:  # the guides now cover the core effect; the public links stay
        need(cards[cid]["origin"] == "web", cid, "expected a web case")
        cards[cid]["origin"], cards[cid]["origin_label"] = "both", both
    ref = next(c["origin_label"] for c in cards.values() if c["origin"] == "ref")
    for cid in dict.fromkeys(ADDED.values()):
        need(cid not in cards, cid, "added case id is already used")
        cards[cid] = {"id": cid, "line": cid.rsplit("-", 1)[0], "kind": ADDED_KIND[cid], "origin": "ref",
                      "origin_label": ref, "title": "", "tax": [], "links": [], "top": None}
    ranks = 0
    for li in (n for n in tree.walk() if n.tag == "li" and n.find("fuc-top-rank")):
        link = only(li, "fuc-top-link", "top list")
        card = cards[link.attrs["href"][1:]]
        card["top"] = (int(only(li, "fuc-top-rank", "top list").text()), link.text(),
                       only(li, "fuc-top-reason", "top list").text())
        ranks += 1
    need(ranks == 20, "top list", f"expected 20 entries, read {ranks}")
    return cards, names


# ---------------------------------------------------------------- rendering one case

def row_state(name):
    if "ยกเลิก" in name:
        return "cancel", "ยกเลิก"
    if re.search(r"ส่งคืน|รับคืน|คืนสินค้า|คืนเงิน", name):
        return "return", "คืน"
    return "", ""


def doc_label(doc, where):
    if not doc:
        return f'<span class="fc-nodoc">{NO_DOC}</span>'
    m = re.fullmatch(r"([^()]+?)\s*\((.+)\)", doc)  # number with a suffix such as (ครั้งที่ 1)
    if m:
        return f'<code>{esc(m[1], where)}</code> <small class="fc-suffix">({esc(m[2], where)})</small>'
    return f"<code>{esc(doc, where)}</code>"


def short(label):
    """The figure already shows whether it is money or a count."""
    return re.sub(r"\s*\((จำนวน|บาท)\)", "", label)


def stated(m, value, signed=False):
    if m.get("words") and value != NS:
        return m["words"][value]
    return fmt(value, m["money"], signed=signed)


def changes(case, n):
    """What this document moves. A figure that does not change is left out."""
    step, out = case["raw"]["steps"][n], []
    w = case["number"]
    for m in case["measures"]:
        row = m["rows"][n]
        label = esc(short(m["label"]), w)
        if m["key"] == "vat" and m.get("single") and "words" not in m:
            if row[0] is not None:
                out.append(f'<li><span class="fc-m">{label}</span> <b class="fc-delta">{stated(m, row[0], signed=True)}</b></li>')
            continue
        i, o, bal = row
        previous = m["rows"][n - 1][2] if n else m["opening"]
        listed = m["key"] in (step.get("moves") or {})  # the data states a movement here
        if not (listed or i is not None or o is not None or bal != previous or NS in (i, o, bal)):
            continue
        parts = []
        if "words" not in m:
            words = dict(m["cols"])
            for side, value in (("in", i), ("out", o)):
                if value is not None:
                    parts.append(f'<b class="fc-delta {side}">{words[side]} {stated(m, value)}</b>')
        if bal is not None:
            left = "" if "words" in m else "เหลือ "
            parts.append(f'<span class="fc-bal">{left}<b>{stated(m, bal)}</b></span>')
        if parts:
            out.append(f'<li><span class="fc-m">{label}</span> {" ".join(parts)}</li>')
    if not out:
        return '<p class="fc-still">ยอดไม่เปลี่ยน</p>'
    return f'<ul class="fc-changes">{"".join(out)}</ul>'


def side_lines(entry, method):
    """[(side, account, amount)] of one accounting method."""
    out = []
    for ln in entry["lines"]:
        for side, key in (("เดบิต", "_dr"), ("เครดิต", "_cr")):
            v = ln[method + key]
            if v not in (None, 0):
                out.append((side, ln["account"], v))
    return out


def dr_cr(lines, where):
    if not lines:
        return f'<p class="fc-silent"><span class="fc-ns">{NOT_YET}</span></p>'
    return "".join(f'<div class="fc-line {"fc-dr" if s == "เดบิต" else "fc-cr"}"><span class="fc-side">{s}</span>'
                   f'<span class="fc-acc">{esc(a, where)}</span><span class="fc-amt">{fmt(v, True)}</span></div>'
                   for s, a, v in lines)


def load_row_notes():
    exact, part = {}, {}
    for line in ROW_NOTES.read_text(encoding="utf-8").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        key, value = line.split("\t")
        (part if key.startswith("~") else exact)[key.lstrip("~")] = value
    return exact, part


ROW_NOTE, NOTE_PART = {}, {}
NOTE_USED = set()


def plain_say(text):
    """say() with the manual wording, so that the keys of row_notes.tsv do not depend on the case."""
    global WEB_ONLY
    keep, WEB_ONLY = WEB_ONLY, False
    out = say(text)
    WEB_ONLY = keep
    return out


BOTH = '<p class="fc-both">ลงเหมือนกันทั้ง Periodic และ Perpetual</p>'
METHOD_NAMES = ("Periodic (ตรวจนับสิ้นงวด)", "Perpetual (บันทึกต่อเนื่อง)")


def posting(entry, where, moved):
    """The accounting of one record. moved collects notes that belong in the details box."""
    note = entry["note"].strip()
    key = plain_say(note)
    if not entry["lines"]:
        cls, head = posting_note(note)
        shown = next((v for k, v in NOTE_PART.items() if k in key), "")
        generic = re.fullmatch(r"(?:ไม่ลงบัญชี|เอกสารนี้ไม่ลงบัญชี|ยังไม่ระบุการลงบัญชี)\s*(?:\(เป็น[^)]*\))?", note)
        if note and not shown and not generic:
            moved.append((entry["doc_no"], note))
        reason = f" <span>{esc(shown, where)}</span>" if shown else ""
        return f'<p class="{cls}"><strong>{head}</strong>{reason}</p>'
    accounts = {ln["account"] for ln in entry["lines"]}
    periodic, perpetual = side_lines(entry, "periodic"), side_lines(entry, "perpetual")
    need(accounts == {a for _, a, _ in periodic + perpetual}, where,
         f"{entry['doc_no']}: an account line has no amount in either method")
    names = METHOD_NAMES
    if periodic == perpetual:
        body = BOTH + dr_cr(periodic, where)
    elif periodic and perpetual:
        body = "".join(f'<div class="fc-method"><em>{name}</em>{dr_cr(lines, where)}</div>'
                       for name, lines in zip(names, (periodic, perpetual)))
    else:  # one method is not stated: one short label, the reason is under "ต้องตัดสินใจ"
        known, name, other = (periodic, names[0], "Perpetual") if periodic else (perpetual, names[1], "Periodic")
        if periodic and "กิจการที่ลงต้นทุนทุกบิลไม่ต้องทำ" in note:  # not missing: that method skips this step
            rest = f'<p class="fc-nopost">{other}: ไม่ต้องทำ (ลงต้นทุนทุกบิลแล้ว)</p>'
        elif other == "Periodic" and PERIODIC_SILENT.search(note):
            rest = f'<p class="fc-nopost">{other}: ไม่ลงบัญชี</p>'
        else:
            rest = f'<p class="fc-silent">{other}: <span class="fc-ns">{NOT_YET}</span></p>'
        body = f'<div class="fc-method"><em>{name}</em>{dr_cr(known, where)}</div>{rest}'
    if note:
        shown = ROW_NOTE.get(key)
        NOTE_USED.add(key)
        if shown is None:
            moved.append((entry["doc_no"], note))
        elif shown != "-":
            body += f'<p class="fc-note">{esc(shown, where)}</p>'
    return body


def posting_rows(case, moved):
    """Which step shows which entry record: {step index: [html]}."""
    steps, w = case["raw"]["steps"], case["number"]
    cells = {}
    for doc, records in case["entries"].items():
        rows = [n for n, s in enumerate(steps) if s["doc_no"] == doc]
        need(rows, w, f"entry for {doc!r} matches no step")
        processing = [n for n in rows if steps[n]["doc_name"].startswith("ประมวลผล")]
        target = processing[0] if processing else rows[0]
        shared = (f'<p class="fc-note">รายการบัญชีของเอกสาร {doc_label(doc, w)} ทั้งฉบับ</p>'
                  if doc and len(rows) > 1 else "")
        cells[target] = shared + "".join(posting(e, w, moved) for e in records)
        for n in rows:
            if processing and n < target:
                cells[n] = f'<p class="fc-still">ยังไม่ลงบัญชีตอนนี้ (ลงตอนประมวลผล ลำดับ {esc(str(steps[target]["no"]), w)})</p>'
    return cells


def steps_table(case, moved):
    steps, w = case["raw"]["steps"], case["number"]
    posts = posting_rows(case, moved)
    head = ('<colgroup><col class="fc-c1"><col class="fc-c2"><col class="fc-c3"></colgroup>'
            '<thead><tr><th scope="col">ทำอะไร</th><th scope="col">อะไรเปลี่ยน</th><th scope="col">ลงบัญชี</th></tr></thead>')
    body = []
    opening = "".join(f'<li><span class="fc-m">{esc(short(m["label"]), w)}</span> <b>{stated(m, m["opening"])}</b></li>'
                      for m in case["measures"] if m["opening"] is not None)
    notes = "".join(f"<li>{m['note']}</li>" for m in case["measures"] if m["note"])
    if opening or notes:
        body.append(f'<tr class="fc-open"><th scope="row">ยอดตั้งต้น</th>'
                    f'<td colspan="2"><ul class="fc-inline">{opening}{notes}</ul></td></tr>')
    for n, s in enumerate(steps):
        state, badge = row_state(s["doc_name"])
        tag = f'<span class="fc-badge fc-badge-{state}">{badge}</span> ' if state else ""
        detail = f'<p>{esc(s["detail"], w)}</p>' if s["detail"] else ""
        post = f'<td class="fc-post"><span class="fc-cell-label">ลงบัญชี</span>{posts[n]}</td>' if n in posts else '<td class="fc-post fc-empty"></td>'
        cls = f' class="fc-{state}"' if state else ""
        body.append(
            f'<tr{cls}><td class="fc-do"><p class="fc-meta"><span class="fc-step">{esc(str(s["no"]), w)}</span> '
            f'{fmt_date(s["date"], w)} · {doc_label(s["doc_no"], w)}</p>'
            f'<p class="fc-name">{tag}<strong>{esc(s["doc_name"], w)}</strong></p>{detail}</td>'
            f'<td class="fc-chg">{changes(case, n)}</td>{post}</tr>')
    closing = []
    for m in case["measures"]:
        if m.get("single") and "words" not in m:
            continue
        last = m["rows"][-1][2]
        if last is not None:
            closing.append(f'<li><span class="fc-m">{esc(short(m["label"]), w)}</span> <b>{stated(m, last)}</b></li>')
    if closing:
        body.append(f'<tr class="fc-end"><th scope="row">ยอดเมื่อจบ</th>'
                    f'<td colspan="2"><ul class="fc-inline">{"".join(closing)}</ul></td></tr>')
    return f'<table class="fc-steps">{head}<tbody>{"".join(body)}</tbody></table>'


def norm(text):
    return re.sub(r"[\s\"'“”‘’.,;:()]+", "", say(text))


def merged(*groups):
    """Join reader sentences, leaving out one only when another already contains all of it."""
    items = [t.strip() for g in groups for t in g if t.strip()]
    keys = [norm(t) for t in items]
    keep = []
    for i, key in enumerate(keys):
        covered = any((key in other and key != other) or (key == other and j < i)
                      for j, other in enumerate(keys))
        if not covered:
            keep.append(items[i])
    return keep


def ul(items, where):
    return f'<ul>{"".join(f"<li>{esc(t, where)}</li>" for t in items)}</ul>' if items else ""


def box(cls, title, inner, level):
    return f'<div class="fc-box {cls}"><h{level}>{title}</h{level}>{inner}</div>' if inner else ""


STOCK_QUESTION = "กิจการแบบสิ้นงวด (Periodic) จะให้ใบเบิก รับคืนจากการเบิก และปรับปรุงสต็อกลงบัญชีอย่างไร?"
STOCK_MARK = "เฉพาะแบบบันทึกต่อเนื่อง"


TEXT = {}
VERSIONS = {}  # case id -> hash of what the reader sees
DOCS = {}  # example id -> [(document number, document name)] in order
SHOWN = {}  # example id as the animation numbers it -> (case title, page name, case id)


def load_texts(cards):
    texts, current = {}, None
    for line in TEXTS.read_text(encoding="utf-8").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        if line[0] in "?=":
            need(current, "case_texts", "a question or an answer before any case")
            refs, _, words = line[1:].partition("|")
            texts[current]["asks" if line[0] == "?" else "answers"].append((refs, words))
        else:
            current, _, when = line.partition("|")
            need(current in cards and current not in texts and when, "case_texts", f"bad or repeated line: {line!r}")
            texts[current] = {"when": when, "asks": [], "answers": []}
    need(set(texts) == set(cards), "case_texts", f"cases without text: {sorted(set(cards) - set(texts))}")
    return texts


def open_points(card, examples, text):
    """(questions, answers, unknown items that neither covers as (example, item))."""
    cid = card["id"]
    items = {(k, j): u for k, c in enumerate(examples, 1) for j, u in enumerate(c["raw"]["unknown"], 1)}
    covered, questions, answers = set(), [], []
    for refs, question, said in [(*a, questions) for a in text["asks"]] + [(*a, answers) for a in text["answers"]]:
        if refs == "STOCK":
            hit = {key for key, u in items.items() if STOCK_MARK in u}
            need(hit, cid, "?STOCK without a matching unknown item")
            covered |= hit
            question = STOCK_QUESTION
        elif refs and refs != "X":
            for ref in refs.split(","):
                key = tuple(int(n) for n in ref.split(".")) if "." in ref else (1, int(ref))
                need(key in items, cid, f"question points at a missing unknown item {ref}")
                covered.add(key)
        need(question.strip(), cid, "empty question or answer")
        said.append(question)
    rest = [(key, u) for key, u in items.items() if key not in covered]
    return questions, answers, rest


def part(title, inner):
    return f"<h4>{title}</h4>{inner}" if inner else ""


DECIDE = ' <span class="fc-decide">มีข้อต้องตัดสินใจ</span>'


def folded(name, inner, asks):
    """A closed box; an open question inside is announced on the box, so nobody has to open them all."""
    return f'<details class="fc-more"><summary>{name}{DECIDE if asks else ""}</summary>{inner}</details>'


def list_entry(head, parts, shared, asks):
    """The reader sees the title, the use, each story and (added by MOTION_SCRIPT) its animation button.
    Everything else is closed: in one box, or for several examples one box each and one for the case."""
    if len(parts) == 1:
        start, inner = parts[0]
        return f'{head}{start}{folded("รายละเอียดเพิ่มเติม", inner + shared, asks)}</div></article>'
    out = "".join(f'{start}{folded("รายละเอียดเพิ่มเติม", inner, False)}</div>' for start, inner in parts)
    return f'{head}{out}{folded("ข้อควรระวังและหมายเหตุของกรณีนี้", shared, asks)}</article>'


SCENES = json.loads((HERE / "owner_scenes.json").read_text(encoding="utf-8"))


def scene_lines(periodic, perpetual, eid):
    """The entries of one step of the owner's scene, under both methods."""
    def rows(lines):
        need(sum(Decimal(ln["amount"].replace(",", "")) * (1 if ln["side"] == "Dr" else -1) for ln in lines) == 0, eid, "unbalanced scene step")
        return "".join(f'<div class="fc-line fc-{ln["side"].lower()}"><span class="fc-side">{"เดบิต" if ln["side"] == "Dr" else "เครดิต"}</span>'
                       f'<span class="fc-acc">{esc(ln["account"], eid)}</span><span class="fc-amt">{ln["amount"]}</span></div>' for ln in lines)
    if periodic == perpetual:
        return BOTH + rows(perpetual) if perpetual else ""
    return "".join(f'<div class="fc-method"><em>{name}</em>{rows(lines)}</div>' if lines else f'<p class="fc-nopost">{name.split(" ")[0]}: ไม่ลงบัญชี</p>'
                   for name, lines in zip(METHOD_NAMES, (periodic, perpetual)))


def scene_part(eid, heading):
    """(start, closed part) of an example told by the owner's scene, with his own figures."""
    mine, scene = OWNER[eid], SCENES[OWNER[eid]["scene"]]
    body = ('<colgroup><col class="fc-c1"><col class="fc-c2"><col class="fc-c3"></colgroup><thead><tr><th scope="col">ทำอะไร</th>'
            '<th scope="col">อะไรเปลี่ยน</th><th scope="col">ลงบัญชี</th></tr></thead><tbody>')
    see = []
    for n, step in enumerate(scene["steps"], 1):
        if step["checks"] or step["compare"]:
            see = step["checks"] or [f'{row["name"]}: ต้นทุนขาย {row["cells"][0]} กำไร {row["cells"][2]} คงเหลือ {row["cells"][3]} บาท'
                                     for row in step["compare"]["rows"] if eid == "ic-09" or row["current"]]
            continue
        moved = "".join(f'<li><span class="fc-m">{esc(t["label"], eid)} ({esc(t["unit"], eid)})</span> <b class="fc-delta">{t["moves"][n - 1]}</b>'
                        f'<span class="fc-bal">เหลือ <b>{t["values"][n]}</b></span></li>' for t in scene["tiles"] if t["moves"][n - 1])
        lines = scene_lines(step["periodic"], step["gl"], eid)
        changed = f'<ul class="fc-changes">{moved}</ul>' if moved else '<p class="fc-still">ยอดไม่เปลี่ยน</p>'
        body += (f'<tr><td class="fc-do"><p class="fc-meta"><span class="fc-step">{n}</span> {esc(step["menu"], eid)}</p>'
                 f'<p class="fc-name"><strong>{esc(step["title"], eid)}</strong></p><p>{esc(step["what"], eid)}</p></td>'
                 f'<td class="fc-chg">{changed}</td><td class="fc-post"><span class="fc-cell-label">ลงบัญชี</span>'
                 f'{lines or "<p>ไม่มีการลงบัญชี</p>"}</td></tr>')
        for more in step["extra"]:
            body += (f'<tr><td class="fc-do"><p class="fc-meta">เฉพาะแบบสิ้นงวด {esc(more["menu"], eid)}</p>'
                     f'<p class="fc-name"><strong>{esc(more["title"], eid)}</strong></p><p>{esc(more["what"], eid)}</p></td>'
                     f'<td class="fc-chg"><p class="fc-still">จำนวนของไม่เปลี่ยน</p></td><td class="fc-post"><span class="fc-cell-label">ลงบัญชี</span>'
                     f'{scene_lines(more["gl"], [], eid)}</td></tr>')
    need(see, eid, "the scene has no closing check")
    return (f'<div class="fc-ex fc-owner" data-scene="{mine["scene"]}">{heading}<p class="fc-story">{esc(mine["story"], eid)}</p>',
            f'<table class="fc-steps">{body}</tbody></table>' + box("fc-see", "สิ่งที่ควรเห็นเมื่อจบ", ul(see, eid), 3)
            + f'<p class="fc-from">ตัวเลขและอนิเมชั่นของกรณีนี้มาจาก<a href="{scene["guide"]}">คู่มือหลัก</a></p>')


def case_block(card, examples, text):
    """One list case. Visible: when, example, table, what to see, cautions, open questions."""
    global WEB_ONLY
    cid = card["id"]
    web = card["origin"] == "web"
    WEB_ONLY = web
    total = sum(1 for c in examples if c["number"] not in DROPPED) + sum(1 for c in examples if c["number"] in OWNER)
    single = total == 1

    def heading(at, words):
        label = CHOICES[cid][0] if cid in CHOICES else f"ตัวอย่างที่ {at} จาก {total}"
        return "" if single else f'<h3><span class="fc-ex-label">{label}</span> {esc(words, cid)}</h3>'

    need(cid not in CHOICES or len(CHOICES[cid][1]) == total, cid, "the switch names do not match the examples")
    choice = f' data-choice="{CHOICES[cid][0]}"' if cid in CHOICES else ""
    flag = '<span class="fc-unconfirmed">ยังไม่ยืนยันว่าโปรแกรมรองรับ</span>' if web else ""
    out = [f'\n    <article class="fc-case" id="{cid}" data-kind="{card["kind"]}" data-origin="{card["origin"]}"{choice}'
           f' data-top="{card["top"][0] if card["top"] else ""}" aria-labelledby="{cid}-title">'
           f'<h2 class="fc-title" id="{cid}-title"><span class="fc-num">{cid}</span> {esc(card["title"], cid)}</h2>'
           f'{flag}<p class="fc-when"><b>ใช้เมื่อ</b> {esc(text["when"].removeprefix("เมื่อ"), cid)}</p>']
    head, parts, told = out[0], [], []
    moved, more_see = [], []
    for k, c in enumerate(examples, 1):
        WEB_ONLY = c["web"]
        raw, w = c["raw"], c["number"]
        notes = []
        table = steps_table(c, notes)
        if w in OWNER:
            parts.append(scene_part(w, heading(len(parts) + 1, OWNER[w]["head"])))
            told.append([("", s["title"]) for s in SCENES[OWNER[w]["scene"]]["steps"]])
            out.append("".join(parts[-1]) + "</div>")
            if w in DROPPED:
                continue
        if card["line"] in STEP_VIEW:
            STEPS[w] = step_data(c)
        moved += [(w, c["web"], doc, note) for doc, note in notes]
        see = merged(raw["expect"])
        more_see += [(c["web"], t) for t in see[3:]]
        told.append([("" if s["doc_no"] is None else s["doc_no"], s["doc_name"]) for s in raw["steps"]])
        eid = "" if w == cid else f' id="{w}"'
        title = heading(len(parts) + 1, OWNER[w]["own"] if w in OWNER else raw["title"])
        if cid in CHOICES:
            eid += f' data-option="{CHOICES[cid][1][k - 1]}"'
        parts.append((f'<div class="fc-ex"{eid}>{title}<p class="fc-story">{esc(raw["story"], w)}</p>',
                      table + box("fc-see", "สิ่งที่ควรเห็นเมื่อจบ", ul(see[:3], w), 3)))
        out.append("".join(parts[-1]) + "</div>")

    WEB_ONLY = examples[0]["web"] if len(examples) == 1 else web
    pitfalls = merged(*[c["raw"]["pitfalls"] for c in examples])
    care, more_care = pitfalls[:3], pitfalls[3:]
    out.append(box("fc-care", "ข้อควรระวัง", ul(care, cid), 3))
    questions, answers, rest = open_points(card, examples, text)
    rest = [((k, j), u) for (k, j), u in rest if examples[k - 1]["number"] not in DROPPED]
    out.append(box("fc-answer", "ข้อสรุปที่ใช้", ul(answers, cid), 3))
    out.append(box("fc-open-q", "ต้องตัดสินใจ", ul(questions, cid), 3))
    silent = any('class="fc-silent"' in h or "fc-unknown-post" in h for h in out)
    need(questions or not silent, cid, "a row is not stated but the case asks no question")

    # ----- the closed details box
    WEB_ONLY = web
    labels = f'<p>{KINDS[card["kind"]]} · {esc(card["origin_label"], cid)}</p>'
    asked = ""
    if card["top"]:
        rank, question, reason = card["top"]
        asked = f'<p>อันดับ {rank}: {esc(question, cid)} ({esc(TOP_REASON.get(cid, reason), cid)})</p>'
    body = [labels, part("ที่ผู้ใช้ถามบ่อย", asked)]
    body.append(part("สิ่งที่ควรเห็นเพิ่มเติม",
                     "<ul>" + "".join(li(t, w_, cid) for w_, t in more_see) + "</ul>" if more_see else ""))
    WEB_ONLY = web
    body.append(part("ข้อควรระวังเพิ่มเติม", ul(more_care, cid)))
    body.append(part("หมายเหตุด้านภาษี", ul([t.replace(NOT_HIS, "") for t in card["tax"]], cid)))
    if rest:
        rows = "".join(li(u, examples[k - 1]["web"], cid) for (k, _), u in rest)
        body.append(part("หมายเหตุประกอบตัวอย่าง", f"<ul>{rows}</ul>"))
    if moved:
        rows, done = "", set()
        for number, is_web, doc, note in moved:
            WEB_ONLY = is_web
            label = f"{doc_label(doc, number)} " if doc else ""
            row = f"<li>{label}{esc(note, number)}</li>"
            if row not in done:
                done.add(row)
                rows += row
        body.append(part("คำอธิบายการลงบัญชี", f"<ul>{rows}</ul>"))
    WEB_ONLY = web
    links = "".join(f'<li><a href="{html.escape(href)}" target="_blank" rel="noopener noreferrer">{html.escape(say(t))}</a></li>'
                    for href, t in card["links"])
    body.append(part("แหล่งข้อมูลสาธารณะที่อ้างอิง", f'<ul class="fc-sources">{links}</ul>' if links else ""))
    out.append(f'<details class="fc-more"><summary>รายละเอียดเพิ่มเติม</summary>{"".join(body)}</details></article>')
    WEB_ONLY = False
    block = "".join(out)
    version = hashlib.sha1(block.replace(BOTH, "").encode("utf-8")).hexdigest()[:8]
    VERSIONS[cid] = version
    # after the hash: a new option must not undo the reader's review of a case
    numbered = [cid if len(parts) == 1 else f"{cid}-{k}" for k in range(1, len(parts) + 1)]
    DOCS.update(zip(numbered, told))
    SHOWN.update((number, (card["title"], LINES[card["line"]], cid)) for number in numbered)
    parts = [(start + build_options.example_line(number), inner) for number, (start, inner) in zip(numbered, parts)]
    shared = "".join(out[1 + len(parts):-1]) + f'<div class="fc-extra">{"".join(body)}</div>'
    block = list_entry(head, parts, shared, bool(questions))
    return block.replace(f' id="{cid}" data-kind=', f' id="{cid}" data-v="{version}" data-kind=', 1)


def li(text, is_web, where):
    global WEB_ONLY
    keep, WEB_ONLY = WEB_ONLY, is_web
    out = f"<li>{esc(text, where)}</li>"
    WEB_ONLY = keep
    return out


# ---------------------------------------------------------------- the step by step view

STEP_VIEW = set(LINES)  # pages (id prefix) that offer the view
STEPS = {}  # example number -> data read by flow-motion
UP, DOWN = "\u25b2", "\u25bc"


def plain(markup):
    return html.unescape(re.sub(r"<[^>]+>", "", markup))


def figure(m, value):
    """One balance as the reader sees it, and the plain number behind it (to count up to)."""
    number = str(value) if is_num(value) and "words" not in m else None
    return {"v": stated(m, value), "n": number}


def tile_step(m, row, previous, listed):
    """One tile after one step. s: up, down, chg = changed; q = moved, figure not stated;
    na = no movement here and the balance is not stated; same."""
    if m.get("single") and "words" not in m:  # only the movement of a step is known, never a total
        value = row[0]
        if value is None:
            return {"v": fmt(None, True), "n": None, "s": "same", "c": "ขั้นนี้ไม่มีรายการ"}
        state = "q" if value == NS else "up" if value > 0 else "down" if value < 0 else "same"
        arrow = {"up": UP + " ", "down": DOWN + " "}.get(state, "")
        return {"v": stated(m, value, signed=True), "n": None, "s": state,
                "c": arrow + "เฉพาะขั้นนี้ ข้อมูลไม่ได้บอกยอดสะสม"}
    i, o, bal = row
    out = figure(m, bal)
    words = {} if "words" in m else dict(m["cols"])
    moves = [f"{words[side]} {stated(m, v)}" for side, v in (("in", i), ("out", o)) if v is not None and words]
    moved = " / ".join(moves)
    if bal is None or bal == NS or NS in (i, o):
        if listed or moves:
            why = "ข้อมูลไม่ได้บอกยอดคงเหลือ" if bal is None or bal == NS else "ข้อมูลไม่ได้บอกจำนวนที่เคลื่อนไหว"
            out.update(s="q", c=f"{moved}{' · ' if moved else ''}{why}")
        else:  # never "unchanged": there is no figure to compare
            out.update(v=fmt(NS, m["money"]), n=None, s="na", c="ขั้นนี้ไม่มีรายการ ข้อมูลไม่ได้บอกยอด")
    elif previous is None or previous == NS:
        if listed or moves:
            out.update(s="chg", c=f"{moved}{' · ' if moved else ''}ยอดก่อนขั้นนี้ไม่ได้บอก")
        else:
            out.update(s="same", c="ไม่เปลี่ยน")
    elif bal == previous:
        out.update(s="same", c=f"{moved} · ยอดเท่าเดิม" if moved else "ไม่เปลี่ยน")
    else:
        was = f'เดิม <span class="fc-was">{stated(m, previous)}</span>'
        if "words" in m:
            out.update(s="chg", c=f"{was} เปลี่ยนเป็น {stated(m, bal)}")
        else:
            up = bal > previous
            verb = (words.get("in" if up else "out") if moves else None) or ("เพิ่ม" if up else "ลด")
            detail = moved if len(moves) == 2 else f"{verb} {stated(m, abs(bal - previous))}"
            out.update(s="up" if up else "down", c=f"{was} {UP if up else DOWN} {detail}")
    return out


def computed(case, m):
    """True when a balance of this measure is worked out here because the data does not state it."""
    if m["opening"] is None or (m.get("single") and "words" not in m):
        return False
    if "opening" in case["raw"]:  # the purchasing schema states no money balance at all
        return m["key"] == "money"
    moves = [(s.get("moves") or {}).get(m["key"]) for s in case["raw"]["steps"]]
    return any(mv is not None and mv.get("balance") is None for mv in moves)


def figures(text):
    """The numbers in a text, written one way: 1,070.00 and 1070 are the same figure."""
    return {str(Decimal(x.replace(",", "")).normalize()) for x in re.findall(r"\d[\d,]*(?:\.\d+)?", text)}


def load_facts():
    """{(example number, step number): line}"""
    out = {}
    for line in FACTS.read_text(encoding="utf-8").splitlines():
        if line and not line.startswith("#"):
            number, step, fact = line.split("\t")
            need((number, int(step)) not in out, "step_facts", f"{number} step {step} is listed twice")
            out[number, int(step)] = fact
    return out


FACT = {}
FACT_USED = set()


def fact_of(case, n):
    if "says" in case:  # a case worked out for another VAT type brings its own lines
        return esc(case["says"][n], case["number"])
    key = (case["number"], n + 1)
    if case["number"] in DROPPED:
        return ""
    fact = FACT.get(key, "").strip()
    need(fact, case["number"], f"step_facts.tsv has no line for step {n + 1}")
    need(len(fact) <= 46, case["number"], f"step {n + 1}: the fact is longer than 46 characters")
    unknown = figures(fact) - figures(json.dumps(case["raw"], ensure_ascii=False, default=str))
    need(not unknown, case["number"], f"step {n + 1}: the fact has figures that are not in the case: {sorted(unknown)}")
    FACT_USED.add(key)
    return esc(fact, case["number"])


ACT, ACT_USED = {}, set()


def act_of(case, n):
    """The activity of step n (0 = the story) of a case with a switch: the same words for every value."""
    cid = case["number"].rsplit("-", 1)[0]
    if cid not in CHOICES:
        return {}
    if not ACT:
        for line in ACTS.read_text(encoding="utf-8").splitlines():
            if line and not line.startswith("#"):
                name, step, words = line.split("\t")
                need((name, int(step)) not in ACT, "choice_acts", f"{name} step {step} is listed twice")
                ACT[name, int(step)] = words
    words = ACT.get((cid, n), "").strip()
    need(words, cid, f"choice_acts.tsv has no line for step {n}")
    unknown = figures(words) - figures(json.dumps(case["raw"], ensure_ascii=False, default=str))
    need(not unknown, case["number"], f"step {n}: the activity has figures that this example does not have: {sorted(unknown)}")
    ACT_USED.add((cid, n))
    return {"act": esc(words, cid)}


def step_data(case):
    """Everything the player shows, from the same normalised values as the table."""
    steps, w = case["raw"]["steps"], case["number"]
    posts = posting_rows(case, [])
    tiles = [{"label": esc(short(m["label"]), w), "unit": "บาท" if m["money"] else "",
              "note": "ยอดคงเหลือคำนวณจากยอดตั้งต้นและรายการ" if computed(case, m) else ""}
             for m in case["measures"]]
    opening = []
    for m in case["measures"]:
        if m.get("single") and "words" not in m:
            opening.append({"v": fmt(None, True), "n": None, "s": "same", "c": "ข้อมูลไม่มียอดสะสม"})
            continue
        if m["opening"] is None or m["opening"] == NS:
            opening.append({"v": fmt(NS, m["money"]), "n": None, "s": "na", "c": "ข้อมูลไม่ได้บอกยอดตั้งต้น"})
        else:
            opening.append(dict(figure(m, m["opening"]), s="same", c=m["note"] or "ยอดตั้งต้น"))
    out = [{"meta": "", "name": "ยอดตั้งต้น", "plain": "ยอดตั้งต้น", "detail": "ยอดก่อนเริ่มทำขั้นที่ 1",
            "state": "", "badge": "", "post": "", "t": opening, **act_of(case, 0)}]
    for n, s in enumerate(steps):
        state, badge = row_state(s["doc_name"])
        post = posts.get(n, "")
        if not post:
            shown = [k for k in posts if s["doc_no"] and steps[k]["doc_no"] == s["doc_no"]]
            text = (f"รายการบัญชีของเอกสารนี้แสดงที่ลำดับ {esc(str(steps[shown[0]]['no']), w)}" if shown
                    else "ไม่มีรายการบัญชีของขั้นนี้")
            post = f'<p class="fc-still">{text}</p>'
        row = []
        for m in case["measures"]:
            previous = m["rows"][n - 1][-1] if n else m["opening"]
            row.append(tile_step(m, m["rows"][n], previous, m["key"] in (s.get("moves") or {})))
        name = esc(s["doc_name"], w)
        out.append({"meta": f'{fmt_date(s["date"], w)} · {doc_label(s["doc_no"], w)}', "name": name,
                    "plain": plain(name), "says": fact_of(case, n), "detail": esc(s["detail"], w) if s["detail"] else "",
                    "state": state, "badge": badge, "post": post, "t": row, **act_of(case, n + 1)})
    return {"tiles": tiles, "steps": out}


def step_scripts(prefix, examples, cards):
    """The balances of every step, read by flow-motion/cases/read.ts to build the animations."""
    if prefix not in STEP_VIEW:
        return ""
    data = {c["number"]: STEPS[c["number"]] for card in cards for c in examples[card["id"]] if c["number"] not in DROPPED}
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    return (f'\n  <script type="application/json" id="fc-step-data">{text}</script>'
            )


def is_taxed(raw):
    return any(re.match("ภาษี(ซื้อ|ขาย)", ln["account"]) for e in raw["entries"] for ln in e["lines"])


def vat_variants(examples, cards):
    """{page: {example: its four VAT types}} for flow-motion/cases/prepare.ts; the pages themselves show the type of the story."""
    maker, out = Variants(HERE), {}
    for list_id, group in examples.items():
        for ex in group:
            number, raw = ex["number"], ex["raw"]
            if list_id in CHOICES or number in DROPPED or not is_taxed(raw) or not maker.types(number, list_id):
                continue
            facts = [FACT[number, n] for n in range(1, len(raw["steps"]) + 1)]
            try:
                made, acts = maker.make(number, list_id, raw, facts, is_money)
            except Problem as err:
                raise DataError(f"{number}: {err}") from err
            types = []
            for kind, (new, results, bills, checks) in made.items():
                item = {"name": kind, "gloss": GLOSS[kind], "results": [esc(r, number) for r in results], "bills": bills}
                if kind != maker.origin(number):
                    for step, act in zip(new["steps"], acts[1:]):
                        step["detail"] = act
                    for e in new["entries"]:
                        if e["lines"]:  # the notes explain figures of the story; what a method skips is still said
                            e["note"] = e["note"] if "กิจการที่ลงต้นทุนทุกบิลไม่ต้องทำ" in e["note"] else "แบบสิ้นงวดไม่ลงบัญชีรายวันจากเอกสารนี้" if PERIODIC_SILENT.search(e["note"]) else ""
                        elif not e["note"] or any(old["lines"] for old in raw["entries"] if old["doc_no"] == e["doc_no"]):
                            e["note"] = "ไม่ลงบัญชี เพราะไม่มีภาษี"
                    case = {**normalise(new, number, cards[list_id]["kind"]), "says": results}
                    item.update({**step_data(case), "expect": [esc(c, number) for c in checks]})
                types.append(item)
            out.setdefault(LINES[cards[list_id]["line"]], {})[number] = {"original": maker.origin(number), "acts": [esc(a, number) for a in acts], "types": types}
    scenes = {eid for eid in OWNER if SCENES[OWNER[eid]["scene"]] and OWNER[eid]["scene"].split("/")[0] != "cost"}
    for eid in scenes:
        shown = f"{eid}-1" if (f"{eid}-1", 0) in maker.words else eid
        out.setdefault(LINES[eid.split("-")[0]], {})[f"scene:{OWNER[eid]['scene']}"] = {"story": maker.word(shown, 0)}
    extra = sorted(set(maker.words) - maker.used)
    need(not extra, "vat_stories / vat_acts", f"lines that match no example: {extra[:5]}")
    return out


# ---------------------------------------------------------------- the pages

def posting_note(note):
    """Heading for a document with no debit/credit lines, decided by what its note says."""
    if re.search(r"ไม่ลงบัญชี|ไม่มีการลงบัญชี|ไม่บันทึกบัญชี|ไม่มีรายการบัญชี", note):
        return "fc-nopost", "ไม่มีการลงบัญชี"
    if NS in note or "ไม่ได้ระบุ" in note or NOT_YET in note:
        return "fc-unknown-post", f"{NOT_YET}การลงบัญชี"
    return "fc-nopost", "ไม่มีรายการเดบิต / เครดิต"


SILENT = '<dt>บัญชี</dt><dd><span class="fuc-unstated">ยังไม่ระบุ</span></dd>'
CSS_LINK = '  <link rel="stylesheet" href="../assets/flow-cases.css">\n'


def clean_list(text):
    """Remove everything a previous run inserted."""
    text = text.replace(CSS_LINK, "")
    text = re.sub(r'<p class="fuc-example[^"]*">.*?</p>\n', "", text)
    return re.sub(r'<dt>บัญชี</dt><dd><a class="fuc-see-example"[^>]*>[^<]*</a></dd>', SILENT, text)


def load_mapping():
    """Section 6 of the list page report: source id -> list id, or None when excluded."""
    text = MAPPING.read_text(encoding="utf-8").split("\n## 6.")[1].split("\n## 7.")[0]
    parts = re.split(r"\n### 6\.\d ", text)[1:]
    need(len(parts) == 3, "mapping", "expected the three tables 6.1 to 6.3")
    mapping = {**ADDED, **MORE_EXAMPLES}
    for n, part in enumerate(parts):
        source = "WEB" if n == 2 else "SML"
        for row in part.splitlines():
            if not row.startswith("| `"):
                continue
            cells = [c.strip() for c in row.strip().strip("|").split("|")]
            for old, new in zip(cells[::2], cells[1::2]):
                key = f"{source}:{old.strip('`')}"
                need(key not in mapping, "mapping", f"{key} listed twice")
                m = re.fullmatch(r"`([a-z]+-\d+)`", new)
                need(m or "คัดออก" in new, "mapping", f"cannot read {key}: {new!r}")
                mapping[key] = m[1] if m else None
    return mapping


def load_cases(mapping, lists):
    files = [HERE / "cases-purchase.json"] + [HERE / "cases" / f"{n}.json" for n in LINES.values() if n != "purchase"]
    cases, excluded, seen = [], [], set()
    for f in files:
        need(f.exists(), f.name, "data file not found")
        data = json.loads(f.read_text(encoding="utf-8-sig"), parse_float=Decimal, parse_int=Decimal)
        need(isinstance(data, list) and data, f.name, "data must be a non-empty array")
        for raw in data:
            src = raw["src_ids"]
            need(src, f.name, "a case without ids")
            for i in src:
                need(i in mapping, f.name, f"{i} is not in the mapping")
                need(i not in seen, f.name, f"{i} used twice")
                seen.add(i)
            ids = list(dict.fromkeys(mapping[i] for i in src if mapping[i]))
            if not ids:
                excluded.append((f.stem, src, raw["title"]))
                continue
            for i in ids:
                need(i in lists, f.name, f"{i} is not a case on the list page")
            cases.append({"file": f.stem, "raw": raw, "ids": ids})
    return cases, excluded


def marked(text, block, before=None, after=None):
    """Put block between markers, replacing an earlier one; keeps the file's line ending."""
    eol = "\r\n" if "\r\n" in text else "\n"
    block = f"<!-- cases:start -->\n{block}\n  <!-- cases:end -->".replace("\n", eol)
    pattern = re.compile(r"<!-- cases:start -->.*?<!-- cases:end -->", re.S)
    if pattern.search(text):
        return pattern.sub(lambda m: block, text)
    if before:
        need(text.count(before) == 1, "home page", f"anchor not found: {before}")
        return text.replace(before, block + eol + "  " + before)
    m = re.search(after, text)
    need(m, "home page", "anchor line not found")
    return text[:m.end()] + eol + "    " + block + text[m.end():]


def home_block(counts, names):
    rows = ""
    for p, n in LINES.items():
        his = "".join(f'<a href="{href}">{html.escape(text)}</a>' for href, text in OWNER_LINKS.get(p, []))
        rows += (f'\n        <tr><th scope="row">{html.escape(names[p])}</th>'
                 f'<td><a href="flow/cases-{n}.html">▶ {counts[p]} กรณี</a></td>'
                 f'<td>{his or "<span>ยังไม่มี</span>"}</td></tr>')
    total = sum(counts.values())
    return ('  <section id="motion" aria-labelledby="motion-title">\n'
            '    <h2 id="motion-title">เรียนรู้จากอนิเมชั่น</h2>\n'
            f'    <p>เลือกระบบ แล้วกดดูทีละขั้น เห็นเอกสาร สินค้า และเงินเดินทาง พร้อมยอดที่เปลี่ยน รวม {total} กรณี</p>\n'
            '    <div class="bc-ref-table-wrap"><table class="by-system">\n'
            '      <thead><tr><th scope="col">ระบบ</th><th scope="col">กรณีที่เจอจริง</th><th scope="col">ต้นฉบับของเจ้าของคู่มือ</th></tr></thead>\n'
            f'      <tbody>{rows}\n      </tbody>\n    </table></div>\n  </section>\n'
            '  <section id="options" aria-labelledby="options-title">\n    <h2 id="options-title">ตัวเลือกของระบบ (Option)</h2>\n'
            f'    <a class="guide-link" href="flow/options.html">ดูว่าแต่ละตัวเลือกทำอะไร และตัวไหนขัดกัน <span>{len(build_options.OPTIONS)} ตัว · {len(build_options.DATA["tabs"])} หมวด</span></a>\n'
            f'    <a class="guide-link" href="flow/options.html#papers">เลือกตามเมนู เช่น ใบสั่งซื้อ บิลขาย แล้วดูว่าตั้ง option อะไรได้บ้าง <span>{len(build_options.PAPERS)} เมนู</span></a>\n'
            '    <a class="guide-link" href="flow/options.html#topic-1">เฉพาะเรื่องต้นทุน</a>\n'
            '    <a class="guide-link" href="flow/options.html#topic-2">เฉพาะเรื่องอนุมัติ</a>\n  </section>\n'
            '  <section id="todo" aria-labelledby="todo-title">\n    <h2 id="todo-title">เรื่องที่ค้างไว้คุยต่อ</h2>\n'
            f'    <a class="guide-link" href="flow/todo.html">ดูรายการทั้งหมด <span>รอตัดสินใจ {build_todo.count(TEXT)[0]} เรื่อง · รออ่านตรวจ {build_todo.count(TEXT)[1]} กรณี</span></a>\n  </section>')


def flow_block(names):
    links = " · ".join(f'<a href="cases-{n}.html">{html.escape(names[p])}</a>' for p, n in LINES.items())
    return f'    <p class="hint">กรณีใช้งานพร้อมตัวอย่างตัวเลข: {links}</p>'


def read(path):
    with open(path, encoding="utf-8", newline="") as f:
        return f.read()


def write(path, text):
    with open(path, "w", encoding="utf-8", newline="") as f:
        f.write(text)


SCRIPT = r"""
  <script>
  (function () {
    var KEY = "bc-case-review-v1";
    var ORDER = __ORDER__;
    var VERSIONS = __VERSIONS__;
    var cases = Array.prototype.slice.call(document.querySelectorAll("article.fc-case"));
    var menu = document.querySelector(".fc-menu");
    var search = document.getElementById("fc-search");
    var status = document.getElementById("fc-status");
    var chips = Array.prototype.slice.call(document.querySelectorAll(".fc-filter button"));
    var state = { kind: "all", origin: "all", top: "all", q: "" };
    var texts = cases.map(function (el) { return el.textContent.toLowerCase(); });

    function apply() {
      var words = state.q.toLowerCase().split(/\s+/).filter(Boolean), shown = 0;
      cases.forEach(function (el, i) {
        var ok = (state.kind === "all" || el.dataset.kind === state.kind)
          && (state.origin === "all" || el.dataset.origin === state.origin)
          && (state.top === "all" || el.dataset.top !== "")
          && words.every(function (w) { return texts[i].indexOf(w) !== -1; });
        el.hidden = !ok;
        document.querySelector('.fc-index li[data-id="' + el.id + '"]').hidden = !ok;
        if (ok) shown++;
      });
      chips.forEach(function (b) {
        b.setAttribute("aria-pressed", String(state[b.dataset.group] === b.dataset.value));
      });
      status.textContent = shown ? "แสดง " + shown + " จาก " + cases.length + " กรณี"
                                 : "ไม่พบกรณีที่ตรงกับคำค้นหรือตัวกรอง";
      document.getElementById("fc-none").hidden = shown !== 0;
    }
    function reset() {
      state = { kind: "all", origin: "all", top: "all", q: "" };
      search.value = "";
      apply();
    }
    chips.forEach(function (b) {
      b.addEventListener("click", function () {
        state[b.dataset.group] = state[b.dataset.group] === b.dataset.value ? "all" : b.dataset.value;
        apply();
      });
    });
    search.addEventListener("input", function () { state.q = search.value; apply(); });
    Array.prototype.forEach.call(document.querySelectorAll(".fc-reset"), function (b) {
      b.addEventListener("click", reset);
    });
    function reveal() {
      var el = location.hash && document.getElementById(location.hash.slice(1));
      var box = el && el.closest("article.fc-case");
      if (box && box.hidden) { reset(); el.scrollIntoView(); }
    }
    window.addEventListener("hashchange", reveal);
    function offset() {
      var h = document.querySelector(".fc-bar").offsetHeight;
      document.documentElement.style.setProperty("--fc-bar", h + 8 + "px");
    }
    window.addEventListener("resize", offset);
    var opened = [];
    window.addEventListener("beforeprint", function () {
      opened = Array.prototype.slice.call(document.querySelectorAll("details.fc-more:not([open])"));
      opened.forEach(function (d) { d.open = true; });
    });
    window.addEventListener("afterprint", function () {
      opened.forEach(function (d) { d.open = false; });
    });
    menu.querySelector(".fc-index").addEventListener("click", function (e) {
      if (e.target.closest("a")) menu.open = false;
    });
    document.addEventListener("click", function (e) {
      if (menu.open && !menu.contains(e.target)) menu.open = false;
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") menu.open = false;
    });
    document.querySelector(".fc-tools").hidden = false;
    apply();
    offset();
    reveal();

    // Checking aid: only on a local preview, never on the published pages.
    if (["localhost", "127.0.0.1", "[::1]"].indexOf(location.hostname) === -1) return;
    var memory = {}, canSave = true;
    function load() {
      if (!canSave) return memory;
      try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return memory; }
    }
    function save(id, title, change) {
      var all = load();
      var item = all[id] || { s: "", n: "" };
      // a mark made on other content is kept apart and does not count for this one
      if (item.v !== VERSIONS[id]) { item.old = item.s || item.old; item.s = ""; }
      for (var k in change) item[k] = change[k];
      if (item.s) delete item.old;
      item.v = VERSIONS[id];
      item.t = title;
      if (item.s || item.n || item.old) all[id] = item; else delete all[id];
      memory = all;
      if (canSave) {
        try { localStorage.setItem(KEY, JSON.stringify(all)); }
        catch (e) { canSave = false; warn(); }
      }
      paint();
    }
    var bar = document.querySelector(".fc-bar");
    var row = document.createElement("div");
    row.className = "fc-review-bar";
    row.innerHTML = '<span class="fc-progress" role="status"></span>'
      + '<button type="button" class="fc-copy" title="คัดลอกกรณีที่ทำเครื่องหมายจากทั้ง 14 หน้า">คัดลอกผลตรวจ</button>'
      + '<span class="fc-msg" role="status"></span>';
    bar.appendChild(row);
    offset();
    var msg = row.querySelector(".fc-msg");
    function warn() { msg.textContent = "เบราว์เซอร์นี้บันทึกไม่ได้ เครื่องหมายจะหายเมื่อปิดหน้า ให้คัดลอกก่อนปิด"; }
    try {
      localStorage.setItem(KEY + "-test", "1");
      localStorage.removeItem(KEY + "-test");
    } catch (e) { canSave = false; warn(); }

    var widgets = cases.map(function (el) {
      var title = el.querySelector(".fc-title").textContent.replace(el.id, "").trim();
      var w = document.createElement("div");
      w.className = "fc-review";
      w.innerHTML = '<button type="button" data-s="ok">ถูกต้อง</button>'
        + '<button type="button" data-s="fix">ต้องแก้</button>'
        + '<input type="text" maxlength="300" placeholder="จดสั้นๆ ว่าต้องแก้อะไร" aria-label="บันทึกของกรณี ' + el.id + '">'
        + '<p class="fc-stale" hidden></p>';
      var boxes = el.querySelectorAll("details.fc-more");
      boxes[boxes.length - 1].appendChild(w);
      w.addEventListener("click", function (e) {
        var b = e.target.closest("button");
        if (!b) return;
        var now = mark(el.id, load()[el.id]);
        save(el.id, title, { s: now === b.dataset.s ? "" : b.dataset.s });
      });
      w.querySelector("input").addEventListener("input", function () {
        save(el.id, title, { n: this.value });
      });
      return w;
    });
    function mark(id, item) {
      return item && item.v === VERSIONS[id] ? item.s : "";
    }
    function earlier(id, item) {
      if (!item) return "";
      var s = item.v === VERSIONS[id] ? item.old : item.s || item.old;
      return s === "ok" ? "ถูกต้อง" : s === "fix" ? "ต้องแก้" : "";
    }
    function paint() {
      var all = load(), done = 0;
      cases.forEach(function (el, i) {
        var item = all[el.id] || { s: "", n: "" };
        var now = mark(el.id, item), before = earlier(el.id, item);
        if (now) done++;
        var stale = widgets[i].querySelector(".fc-stale");
        stale.hidden = !before;
        stale.textContent = before ? "เคยทำเครื่องหมาย “" + before + "” บนเนื้อหารุ่นก่อน โปรดตรวจใหม่" : "";
        widgets[i].querySelectorAll("button").forEach(function (b) {
          b.setAttribute("aria-pressed", String(now === b.dataset.s));
        });
        var input = widgets[i].querySelector("input");
        if (document.activeElement !== input) input.value = item.n;
        el.dataset.review = now;
        document.querySelector('.fc-index li[data-id="' + el.id + '"]').dataset.review = now;
      });
      row.querySelector(".fc-progress").textContent = "ตรวจแล้ว " + done + "/" + cases.length;
      offset();
    }
    function report() {
      var all = load();
      function place(id) {
        var m = id.split("-");
        return ORDER.indexOf(m[0]) * 1000 + Number(m[1]);
      }
      return Object.keys(all).sort(function (a, b) { return place(a) - place(b); }).map(function (id) {
        var item = all[id];
        var now = mark(id, item), before = earlier(id, item);
        var word = now === "ok" ? "ถูกต้อง" : now === "fix" ? "ต้องแก้"
          : before ? before + " บนรุ่นก่อน ยังไม่ตรวจใหม่" : "ยังไม่ตัดสิน";
        return id + " [" + word + "] " + item.t + (item.n ? " — " + item.n : "");
      }).join("\n");
    }
    row.querySelector(".fc-copy").addEventListener("click", function () {
      var text = report();
      if (!text) { msg.textContent = "ยังไม่มีกรณีที่ทำเครื่องหมายหรือจดบันทึก"; return; }
      var count = text.split("\n").length;
      function manual() {
        var area = document.querySelector(".fc-copy-area");
        if (!area) {
          area = document.createElement("textarea");
          area.className = "fc-copy-area";
          area.rows = 6;
          row.appendChild(area);
        }
        area.value = text;
        area.select();
        msg.textContent = "คัดลอกอัตโนมัติไม่ได้ ให้กด Ctrl+C จากกล่องข้อความ";
      }
      if (!navigator.clipboard) return manual();
      navigator.clipboard.writeText(text).then(function () {
        msg.textContent = "คัดลอกแล้ว " + count + " กรณี";
      }, manual);
    });
    window.addEventListener("storage", function (e) { if (e.key === KEY) paint(); });
    paint();
  })();
  </script>"""


# Pages whose cases also exist as an animated scene (the flow-motion app, which index.html links to as well).
MOTION = set(LINES)
MOTION_SCRIPT = """
  <script>
  (function () {
    function link(id, text, cls) {
      var a = document.createElement("a");
      a.className = cls;
      a.href = "../flow-motion/?play#" + id;
      a.textContent = text;
      return a;
    }
    Array.prototype.forEach.call(document.querySelectorAll(".fc-index li"), function (li) {
      var a = link(li.dataset.id, "\u25b6 ดูอนิเมชั่น", "fc-motion");
      a.setAttribute("aria-label", "ดูอนิเมชั่นของ " + li.textContent);
      li.classList.add("fc-has-motion");
      li.appendChild(a);
    });
    Array.prototype.forEach.call(document.querySelectorAll("article.fc-case .fc-ex"), function (el) {
      // the scene page numbers the examples of a case: pu-05-1, pu-05-2
      var article = el.closest("article"), all = article.querySelectorAll(".fc-ex");
      var a = link(article.id + (all.length > 1 ? "-" + (Array.prototype.indexOf.call(all, el) + 1) : ""), "\u25b6 ดูอนิเมชั่น", "fc-motion fc-motion-main");
      if (el.dataset.scene) a.textContent += " (มีเสียง)";
      el.querySelector(".fc-story").insertAdjacentElement("afterend", a);
    });
    Array.prototype.forEach.call(document.querySelectorAll(".fc-opt"), function (a) {
      a.href = "options.html?ex=" + a.dataset.ex + a.hash;
    });
    // the buttons moved the page: bring the chosen case back into view
    var target = location.hash && document.getElementById(location.hash.slice(1));
    if (target) target.scrollIntoView();
  })();
  </script>"""


def head_of(title, description):
    return f'''<!doctype html>
<html lang="th">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{title} | BC Ai Account</title>
  <meta name="description" content="{description}">
  <script src="../assets/theme.js"></script>
  <link rel="stylesheet" href="../assets/global.css">
  <link rel="stylesheet" href="../assets/flow-cases.css">
</head>'''


def option_head():
    return with_options(head_of(f"ตัวเลือกของระบบ ({len(build_options.OPTIONS)} ตัว)", "ตัวเลือกของ BC Ai Account แยกตามหมวด พร้อมตัวอย่าง และตัวตรวจข้อขัดกัน"))


def with_options(head):
    css = '  <link rel="stylesheet" href="../assets/flow-cases.css">\n'
    return head.replace(css, css + css.replace("flow-cases", "options"))


def system_page(prefix, names, cards, examples, blocks):
    name, w = names[prefix], prefix
    order = list(LINES)
    at = order.index(prefix)
    near = ""
    for step, word, cls in ((-1, "‹ ก่อน", "fc-prev"), (1, "ถัดไป ›", "fc-next")):
        if 0 <= at + step < len(order):
            other = order[at + step]
            near += (f'<a class="{cls}" href="cases-{LINES[other]}.html" title="{html.escape(names[other])}" '
                     f'aria-label="ระบบ{html.escape(names[other])}">{word}</a>')
        else:
            near += f'<a class="{cls}" href="usecases.html">{"‹" if step < 0 else "›"} เมนูระบบ</a>'
    kinds = Counter(c["kind"] for c in cards)
    origins = Counter(c["origin"] for c in cards)
    labels = {c["origin"]: c["origin_label"].split(" · ")[0] for c in cards}

    def chip(group, value, text, count):
        return (f'<button type="button" data-group="{group}" data-value="{value}" aria-pressed="false">'
                f'{html.escape(text)} <span>{count}</span></button>')

    asked = sum(1 for c in cards if c["top"])
    chips = (("".join(chip("kind", k, t, kinds[k]) for k, t in KINDS.items() if kinds[k]))
             + "".join(chip("origin", o, labels[o], origins[o]) for o in ("ref", "both", "web") if origins[o])
             + (chip("top", "yes", "ถามบ่อย", asked) if asked else ""))
    index = "".join(
        f'<li data-id="{c["id"]}"><a href="#{c["id"]}"><span class="fc-num">{c["id"]}</span>'
        f'<span>{html.escape(say(c["title"]))}</span></a></li>' for c in cards)
    total = len(cards)
    body = f'''
<body class="flow-page flow-doc flow-cases" id="top">
  <nav class="docs-path" aria-label="ตำแหน่งในคู่มือ">
    <a href="../index.html">คู่มือทั้งหมด</a><span aria-hidden="true">/</span>
    <a href="usecases.html">กรณีใช้งานแยกตามระบบ</a><span aria-hidden="true">/</span>
    <span>{html.escape(name)}</span>
  </nav>

  <header>
    <div class="mast">
      <span class="brand">BC Ai Account &nbsp; / &nbsp; กรณีใช้งาน</span>
      <button id="print" type="button" onclick="window.print()">พิมพ์หน้านี้</button>
    </div>
    <h1>{html.escape(name)} ({total} กรณี)</h1>
    <p>ตัวเลขเป็นตัวเลขสมมติ วันที่เป็น วัน/เดือน/ปี พ.ศ. · <span class="fc-badge fc-badge-cancel">ยกเลิก</span> <span class="fc-badge fc-badge-return">คืน</span> เอกสารย้อนรายการ · <span class="fc-ns">{NOT_YET}</span> ข้อมูลต้นทางไม่ได้บอก</p>
  </header>

  <div class="fc-bar">
    <nav class="fc-near" aria-label="ระบบก่อนหน้าและถัดไป">{near}</nav>
    <details class="fc-menu">
      <summary>กรณีในหน้านี้ ({total})</summary>
      <div class="fc-panel">
        <div class="fc-tools" hidden>
          <input type="search" id="fc-search" placeholder="ค้นหาในหน้านี้" aria-label="ค้นหาในหน้านี้">
          <div class="fc-filter" role="group" aria-label="กรองกรณี">{chips}</div>
          <p class="fc-status"><span id="fc-status" role="status"></span> <button type="button" class="fc-reset">ล้างตัวกรอง</button></p>
        </div>
        <ul class="fc-index">{index}</ul>
      </div>
    </details>
  </div>

  <main>
    <p class="fc-none-found" id="fc-none" hidden>ไม่พบกรณีที่ตรงกับคำค้นหรือตัวกรอง <button type="button" class="fc-reset">ล้างตัวกรอง</button></p>{blocks}
  </main>

  <nav class="fc-near fc-near-end" aria-label="ระบบก่อนหน้าและถัดไป (ท้ายหน้า)">{near}</nav>
  <footer>
    <a href="usecases.html">เมนูกรณีใช้งานทุกระบบ</a>
    <a href="#top">กลับขึ้นบน ↑</a>
  </footer>
{SCRIPT.replace("__ORDER__", json.dumps(order)).replace("__VERSIONS__", json.dumps(VERSIONS, separators=(",", ":")))}{step_scripts(prefix, examples, cards)}{MOTION_SCRIPT if prefix in MOTION else ""}
</body>
</html>
'''
    title = f"กรณีใช้งาน: {html.escape(name)} ({total} กรณี)"
    return head_of(title, f"{html.escape(name)} {total} กรณี อ่านจบทีละกรณี พร้อมตัวอย่างตัวเลขและการลงบัญชี") + body


# One line on what each page covers (menu page)
COVERS = {
    "pu": "ขอซื้อ สั่งซื้อ รับของ ตั้งหนี้ มัดจำ ส่งคืน และยกเลิกเอกสารซื้อ",
    "sa": "เสนอราคา สั่งขาย ออกบิล มัดจำ ใบลดหนี้ วงเงินเครดิต และการจัดส่ง",
    "pos": "ขายหน้าร้าน รับชำระ คืนสินค้า ใบกำกับภาษี แต้มสมาชิก และปิดกะ",
    "ic": "รับ เบิก โอน ตรวจนับ ปรับปรุง ล็อต ซีเรียล และสต็อกติดลบ",
    "pd": "ประกอบและผลิตสินค้า เบิกวัตถุดิบและรับสินค้าสำเร็จรูป",
    "ap": "ตั้งหนี้อื่น เพิ่มและลดหนี้ รับวางบิล จ่ายชำระ และหักกลบหนี้",
    "ar": "ตั้งหนี้อื่น วางบิล รับชำระ ออกใบเสร็จ แต้มสะสม และเงินโอนเกิน",
    "cs": "เงินสดย่อย รายได้อื่น ค่าใช้จ่ายอื่น และการแก้ไขยกเลิก",
    "bk": "ฝาก ถอน โอน เช็ครับ เช็คจ่าย เช็คเด้ง บัตรเครดิต และกระทบยอด",
    "gl": "โอนเอกสารเข้าบัญชี ผ่านรายการ ปรับปรุง และรายงานบัญชี",
    "tx": "ภาษีซื้อ ภาษีขาย หัก ณ ที่จ่าย ใบ 50 ทวิ และแบบยื่นภาษี",
    "fa": "ซื้อ ขึ้นทะเบียน คิดค่าเสื่อมราคา และขายสินทรัพย์",
    "cl": "ปรับปรุง ปิดงวด ล็อกงวด และปิดบัญชีสิ้นปี",
    "st": "ตั้งค่าเริ่มต้น ยอดยกมา สิทธิ์ผู้ใช้ เลขที่เอกสาร และการพิมพ์",
}


def menu_page(names, cards):
    by_line = Counter(c["line"] for c in cards.values())
    origin = Counter(c["origin"] for c in cards.values())
    items = "".join(
        f'<li id="line-{p}"><a href="cases-{n}.html"><strong>{html.escape(names[p])}</strong>'
        f'<span>{COVERS[p]}</span><em>{by_line[p]} กรณี</em></a></li>' for p, n in LINES.items())
    pages = json.dumps({p: f"cases-{n}.html" for p, n in LINES.items()})
    total = len(cards)
    body = f'''
<body class="flow-page flow-doc flow-menu" id="top">
  <script>
  (function () {{
    // Old links to usecases.html#<case id> move on to the same case on its system page.
    var pages = {pages};
    function forward() {{
      var m = /^#([a-z]+)-\\d+(-\\d+)?$/.exec(location.hash);
      if (m && pages[m[1]]) location.replace(pages[m[1]] + location.hash);
    }}
    window.addEventListener("hashchange", forward);
    forward();
  }})();
  </script>
  <nav class="docs-path" aria-label="ตำแหน่งในคู่มือ">
    <a href="../index.html">คู่มือทั้งหมด</a><span aria-hidden="true">/</span>
    <a href="index.html">ภาพรวมขั้นตอนระบบ</a><span aria-hidden="true">/</span>
    <span>กรณีใช้งานแยกตามระบบ</span>
  </nav>

  <header>
    <div class="mast">
      <span class="brand">BC Ai Account &nbsp; / &nbsp; กรณีใช้งานทางธุรกิจ</span>
      <button id="print" type="button" onclick="window.print()">พิมพ์เมนู</button>
    </div>
    <h1>กรณีใช้งานแยกตามระบบ ({total} กรณี · {len(LINES)} สายงาน)</h1>
    <p>เลือกระบบที่ต้องการ แต่ละหน้ามีกรณีของระบบนั้นครบในตัว อ่านและตรวจได้โดยไม่ต้องสลับหน้า</p>
    <p>อ้างอิงโปรแกรม {origin["ref"]} กรณี · ทั้งสองแหล่ง {origin["both"]} กรณี · ถามจากผู้ใช้จริง (ยังไม่ยืนยันว่าโปรแกรมรองรับ) {origin["web"]} กรณี</p>
  </header>

  <main>
    <ul class="fc-systems">{items}</ul>
  </main>
</body>
</html>
'''
    return head_of(f"กรณีใช้งานแยกตามระบบ ({total} กรณี · {len(LINES)} สายงาน)",
                   "เมนูกรณีใช้งานของ BC Ai Account แยกหน้าตามระบบ") + body


def set_titles(cards, examples):
    """A title describes the aligned case: the data's own, or case_titles.tsv for several examples."""
    given = dict(line.split("\t") for line in TITLES.read_text(encoding="utf-8").splitlines() if line.strip())
    for cid, card in cards.items():
        many = len(examples[cid]) > 1
        need(many == (cid in given), cid, "case_titles.tsv must list exactly the cases with several examples")
        card["title"] = OWNER.get(cid, {}).get("title") or (given[cid] if many else examples[cid][0]["raw"]["title"])


def main(argv):
    out = None
    if argv[:1] == ["--out"] and len(argv) == 2:
        out = Path(argv[1])
    elif argv:
        print(__doc__)
        return 2
    try:
        cards, names = load_cards()
        TEXT.update(load_texts(cards))
        exact, parts = load_row_notes()
        ROW_NOTE.update(exact)
        NOTE_PART.update(parts)
        FACT.update(load_facts())
        cases, excluded = load_cases(load_mapping(), cards)
        total = Counter(i for c in cases for i in c["ids"])
        seq, examples = Counter(), {}
        # an example that serves a second list case is shown in full under both
        for c in cases:
            for list_id in c["ids"]:
                seq[list_id] += 1
                number = f"{list_id}-{seq[list_id]}" if total[list_id] > 1 else list_id
                ex = {"file": c["file"], "raw": c["raw"], "ids": c["ids"]}
                ex.update(normalise(c["raw"], number, cards[list_id]["kind"]))
                examples.setdefault(list_id, []).append(ex)
        missing = [i for i in cards if i not in examples]
        need(not missing, "cases", f"list cases without an example: {missing}")
        built, lines = {}, {}
        for prefix, name in LINES.items():
            members = sorted((c for c in cards.values() if c["line"] == prefix),
                             key=lambda c: int(c["id"].rsplit("-", 1)[1]))
            need(members, prefix, "no case for this line")
            lines[prefix] = members
        set_titles(cards, examples)
        blocks = {p: "".join(case_block(c, examples[c["id"]], TEXT[c["id"]]) for c in m) for p, m in lines.items()}
        for prefix, name in LINES.items():
            built[f"cases-{name}.html"] = system_page(prefix, names, lines[prefix], examples, blocks[prefix])
        built["usecases.html"] = menu_page(names, cards)
        built["options.html"] = build_options.page(option_head(), SHOWN, build_options.tag(build_status.load_links(DOCS, build_status.load(DOCS))))
        built["todo.html"] = build_todo.page(with_options(head_of("เรื่องที่ค้างไว้คุยต่อ", "เรื่องที่รอตัดสินใจและรออ่านตรวจ")), SHOWN, cards, {p: (names[p], n) for p, n in LINES.items()}, TEXT)
        folder = out or REPO / "flow"
        for file, text in built.items():
            text = "\n".join(t.rstrip() for t in text.split("\n"))
            write(folder / file, text)
            blocks, shown = text.count("<article class="), text.count('class="fc-ex"')
            print(f"{file}: cases={blocks} examples={shown} "
                  f"tables={text.count('<table')} kB={len(text.encode('utf-8')) // 1024}")
        print(f"cases={len(cards)} examples={len(cases)} excluded={len(excluded)}")
        stale = sorted(set(ROW_NOTE) - NOTE_USED)
        need(not stale, "row_notes", f"lines that match no note: {stale[:5]}")
        extra = sorted(set(FACT) - FACT_USED)
        need(not extra, "step_facts", f"lines that match no step: {extra[:5]}")
        print("stray brackets removed from:", [t[-60:] for t in STRAY] or "none")
        if out is None:
            folder = HERE.parent / "variants"
            folder.mkdir(exist_ok=True)
            states = build_status.load(DOCS)
            (folder / "status.json").write_text(json.dumps(states, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
            costs = build_status.load_costs(DOCS)
            (folder / "costs.json").write_text(json.dumps(costs, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
            flows = build_options.tag(build_status.load_links(DOCS, states))
            (folder / "wiki.json").write_text(json.dumps(build_options.wiki(), ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
            (folder / "flows.json").write_text(json.dumps(flows, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
            print(f"document status: {len(states)} examples")
            variants = vat_variants(examples, cards)
            for name in LINES.values():
                text = json.dumps(variants.get(name, {}), ensure_ascii=False, separators=(",", ":"), default=str)
                (folder / f"{name}.json").write_text(text + "\n", encoding="utf-8", newline="\n")
            print(f"VAT types: {sum(len(v) for v in variants.values())} examples")
            counts = {p: len(v) for p, v in lines.items()}
            home = REPO / "index.html"
            total = re.compile(r"\d+ กรณี(?= · \d+ สายงาน)")  # the count in the hand-written links
            write(home, marked(total.sub(f"{len(cards)} กรณี", read(home)), home_block(counts, names), before='<section id="trans-flags"'))
            flow = REPO / "flow" / "index.html"
            write(flow, marked(total.sub(f"{len(cards)} กรณี", read(flow)), flow_block(names),
                               after=r'<p class="hint"><a href="usecases\.html">[^\n]*?</p>'))
    except (DataError, KeyError, TypeError, ValueError) as err:
        print(f"FAILED: {type(err).__name__}: {err}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
