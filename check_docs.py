"""สคริปต์ตรวจมาตรฐานเอกสาร BC Ai Account (ตาม AGENTS.md)
วิธีรัน: python -X utf8 check_docs.py
ออกด้วย exit code 0 เมื่อผ่านครบทุกข้อ, 1 เมื่อพบข้อขัดแย้งหรือข้อผิดพลาด
"""

from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from functools import lru_cache
from html.parser import HTMLParser
from pathlib import Path
import html
import os
import re
import sys


ROOT = Path(__file__).resolve().parent
SKIP_PARTS = {".git", ".github", ".claude", ".fix7", "__pycache__", "node_modules"}
COST_FILES = [
    "itemcalcaveragecost.html",
    "itemcalcfifo.html",
    "itemcalccustomlotnumber.html",
    "itemcalcfefo.html",
    "itemcalcserial.html",
    "itemcalcstandardcost.html",
]


class DocParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = []
        self.hrefs = []
        self.srcs = []

    def handle_starttag(self, tag, attrs):
        d = dict(attrs)
        if d.get("id") is not None:
            self.ids.append(d["id"])
        if tag == "a" and "href" in d:
            self.hrefs.append(d["href"])
        if tag in ("script", "img", "link"):
            if "src" in d:
                self.srcs.append(d["src"])
            if "href" in d and tag == "link":
                self.srcs.append(d["href"])


@lru_cache(maxsize=None)
def project_files():
    """เดินโฟลเดอร์ครั้งเดียวต่อการรัน และไม่ลงไปในโฟลเดอร์ที่ข้าม"""
    found = []
    for folder, dirs, names in os.walk(ROOT):
        dirs[:] = [d for d in dirs if d not in SKIP_PARTS]
        found += [Path(folder, n) for n in names if n not in SKIP_PARTS]
    return sorted(found)


@lru_cache(maxsize=None)
def read_text(path, errors="strict"):
    """อ่านแต่ละไฟล์จากดิสก์ครั้งเดียวต่อการรัน"""
    return path.read_text(encoding="utf-8", errors=errors)


def iter_files(suffixes):
    return (p for p in project_files() if p.suffix in suffixes)


def parse_money(cell_html):
    s = re.sub(r"<[^>]+>", "", cell_html).strip().replace(",", "")
    if not s or s in ("-", "—", "–"):
        return Decimal("0")
    try:
        return Decimal(s)
    except Exception:
        return None


# ---------------------------------------------------------------------------
# [7] Regression: ตรวจทั้งข้อความกฎและคำนวณตัวเลขในหน้าเอกสารซ้ำด้วย Decimal
# ---------------------------------------------------------------------------
STOCK_DOC = "inventory/stock-balances.html"
NEG_STOCK_PILLS = ("สต็อกติดลบ / โป๊ว / PL", "ล็อตติดลบ · ไม่ตัด LOT อื่น")
NEG_PILLS = NEG_STOCK_PILLS + ("ผลต่างล็อกต้นทุน (PL)",)
NULL_LAST_DAY = (9999, 12, 31)


def read_doc(rel):
    return read_text(ROOT / rel)


def plain(fragment):
    text = html.unescape(re.sub(r"<[^>]+>", " ", fragment)).replace("−", "-")
    return re.sub(r"\s+", " ", text).strip()


def first_number(text):
    m = re.match(r"[+-]?[\d,]*\.?\d+", text.strip())
    return Decimal(m.group(0).replace(",", "")) if m else None


def element_by_id(txt, element_id):
    """คืน HTML ของ element ที่มี id นี้ (จับคู่แท็กเปิดปิดชื่อเดียวกัน) ไม่พบคืนค่าว่าง"""
    m = re.search(r'<(\w+)\b[^>]*\bid="' + re.escape(element_id) + r'"[^>]*>', txt)
    if not m:
        return ""
    depth = 0
    for t in re.finditer(r"<(/?)" + m.group(1) + r"\b[^>]*>", txt[m.start():]):
        depth += -1 if t.group(1) else 1
        if depth == 0:
            return txt[m.start():m.start() + t.end()]
    return ""


def table_rows(fragment):
    for tr in re.findall(r"<tr\b[^>]*>(.*?)</tr>", fragment, re.S):
        yield [plain(c) for c in re.findall(r"<t[hd]\b[^>]*>(.*?)</t[hd]>", tr, re.S)]


@lru_cache(maxsize=None)
def cost_articles(fn):
    return [
        (m.group(1), dict(re.findall(r'data-([a-z-]+)="([^"]*)"', m.group(2))), m.group(3))
        for m in re.finditer(r'<article\s+id="(ex-\d+)"([^>]*)>(.*?)</article>', read_doc(f"costing/{fn}"), re.S)
    ]


def gl_blocks(body):
    """คืน (หัวใบสำคัญ, [(บัญชี, Perpetual Dr, Perpetual Cr)], หมายเหตุ) ของทุกใบสำคัญในตัวอย่าง"""
    for tbl in re.findall(r'<table class="gl-entry-tbl">.*?</table>', body, re.S):
        for tb in re.findall(r"<tbody>(.*?)</tbody>", tbl, re.S):
            head, lines, note = "", [], ""
            for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", tb, re.S):
                if "<th" in tr:
                    head = plain(re.search(r"<th[^>]*>(.*?)</th>", tr, re.S).group(1))
                elif 'colspan="6"' in tr:
                    note = plain(tr)
                else:
                    tds = re.findall(r"<td([^>]*)>(.*?)</td>", tr, re.S)
                    vals = []
                    for attrs, content in tds[2:]:
                        vals.extend([Decimal(0)] * 2 if 'colspan="2"' in attrs else [parse_money(content) or Decimal(0)])
                    lines.append((plain(tds[1][1]), vals[2], vals[3]))
            yield head, lines, note


def check_fefo_null_last():
    """1. วันหมดอายุว่างอยู่ท้ายคิวเสมอ และคำนวณขอบเขตจากตัวอย่าง FEFO ข้อ 21"""
    bad = []
    for f in iter_files({".html"}):
        rel, txt = f.relative_to(ROOT).as_posix(), read_text(f)
        for m in re.finditer(r"date_expire ASC(?! NULLS LAST)", txt):
            bad.append(f"{rel}:{txt.count(chr(10), 0, m.start()) + 1} เรียงวันหมดอายุโดยไม่ระบุ NULLS LAST")
        for m in re.finditer(r"ใช้วันที่เอกสารแทนวันหมดอายุ", txt):
            bad.append(f"{rel}:{txt.count(chr(10), 0, m.start()) + 1} ใช้วันที่เอกสารแทนวันหมดอายุที่ว่าง")
    for rel, frag in (("costing/itemcalcfefo.html", "ขาออก (จ่ายออก"), ("costing/itemcalcindex.html", "<th>FEFO</th>"),
                      (STOCK_DOC, "<code>cost_type = 3</code>")):
        txt = read_doc(rel)
        rule = plain(txt[txt.index(frag):txt.index(frag) + 1500].split("</tr>")[0].split("</aside>")[0])
        for need in ("date_expire ASC NULLS LAST", "ลำดับรับเข้า", "54"):
            if need not in rule:
                bad.append(f"{rel} กฎ FEFO ไม่ระบุ {need}")

    body = next(b for i, _, b in cost_articles("itemcalcfefo.html") if i == "ex-21")
    legs = [r for r in table_rows(body) if len(r) == 9 and re.match(r"(รับเข้า|ตัดออก) \(", r[2])]
    layers = [(r[4], tuple(int(x) for x in reversed(r[5].split("/"))), Decimal(r[6]), parse_money(r[7])) for r in legs[:3]]
    issue = Decimal(legs[3][6])

    def issue_fefo(rows):
        left, cost, value = issue, Decimal(0), sum(q * p for _, _, q, p in rows)
        for _, _, qty, price in sorted(rows, key=lambda r: r[1] or NULL_LAST_DAY):  # sorted คงลำดับรับเข้าเมื่อวันเท่ากัน
            take = min(left, qty)
            cost, left = cost + take * price, left - take
        return cost, value - cost

    blank = [(lot, None if lot == "LOT-01" else exp, q, p) for lot, exp, q, p in layers]
    for name, rows in (("วันครบ", layers), ("LOT-01 ไม่มีวันหมดอายุ", blank)):
        got = issue_fefo(rows)
        if got != (Decimal(560), Decimal(1840)):
            bad.append(f"FEFO ex-21 {name}: ได้ {got} ต้องเป็น 560.00 คงเหลือ 1,840.00")
    if parse_money(legs[3][8]) != Decimal(560):
        bad.append("FEFO ex-21 มูลค่าขายใบแรกในเอกสารไม่ใช่ 560.00")
    return bad


def check_doc_success():
    """2. ยอดสรุปติดลบได้ แต่สถานะเสร็จตรวจรายสินค้า และจำนวนตั้งรวมต้องเป็นบวก"""
    txt = read_doc(STOCK_DOC)
    text = plain(txt)
    bad = [f"{STOCK_DOC} ยังมีกฎปิดจากยอดรวม: {p}" for p in (
        "(ค้างส่งรวม = 0)", "จำนวนตั้งเท่าจำนวนอ้างอิง", "ไม่เป็นศูนย์หรือ used_status = 1",
        "เมื่อจำนวนที่ดำเนินการเท่ากับจำนวนที่ขอและไม่เป็นศูนย์", "ค้างส่งเป็น 0 และ doc_success ของ 36 ปรับเป็น 1") if p in text]
    rule = plain(element_by_id(txt, "doc-success-rule"))
    for need in ("จำนวนตั้งรวมมากกว่า 0", "ไม่มีสินค้าตัวใดเหลือค้างมากกว่า 0", "ห้ามนำยอดเกินของสินค้าหนึ่งไปหักล้าง", "6, 34, 36, 122, 124"):
        if need not in rule:
            bad.append(f"{STOCK_DOC}#doc-success-rule ไม่ระบุ: {need}")
    cases = set()
    for r in table_rows(element_by_id(txt, "doc-success-cases")):
        items = [tuple(Decimal(x) for x in m) for m in re.findall(r"[A-Z] (\d+) - (\d+) - (\d+) = (-?\d+)", r[1] if len(r) > 4 else "")]
        if not items:
            continue
        remain = [o - d - c for o, d, c, _ in items]
        ordered, total = sum(i[0] for i in items), sum(remain)
        done = int(ordered > 0 and all(x <= 0 for x in remain))
        if remain != [i[3] for i in items] or [first_number(c) for c in r[2:5]] != [ordered, total, done]:
            bad.append(f"{STOCK_DOC}#doc-success-cases คำนวณไม่ตรง: {r}")
        cases.add((tuple(i[:3] for i in items), done))
    d = Decimal
    for need in (((d(10), d(8), d(2)),), 1), (((d(10), d(11), d(0)),), 1), (((d(0), d(0), d(0)),), 0):
        if need not in cases:
            bad.append(f"{STOCK_DOC}#doc-success-cases ขาดกรณี {need}")
    if not any(done == 0 and sum(o - x - c for o, x, c in it) == 0 and [o - x - c for o, x, c in it] == [-1, 1] for it, done in cases):
        bad.append(f"{STOCK_DOC}#doc-success-cases ขาดกรณีสินค้า A -1 และ B +1 ที่ยังไม่ปิด")
    return bad


def check_transfer_gl():
    """3. คู่โอนหลักลงครั้งเดียวที่ 72→70 ฝั่งรับ 70 มีได้เฉพาะคู่ปรับ PL และหมายเหตุต้องตรงกับคู่บัญชี"""
    bad = []
    rule = plain(element_by_id(read_doc("accounting/periodclose.html"), "transfer-gl"))
    for need in ("ลงครั้งเดียว", "GL Action 104/105", "Periodic", "ต้นทุนแฝง"):
        if need not in rule:
            bad.append(f"accounting/periodclose.html#transfer-gl ไม่ระบุ: {need}")
    for fn in COST_FILES:
        for ex, _, body in cost_articles(fn):
            blocks = [(head.lstrip("+").split(" ")[0], head, sum(x[1] for x in lines), note) for head, lines, note in gl_blocks(body)]
            main_value = {doc: dr for doc, head, dr, _ in blocks if "72→70" in head}
            for doc, head, dr, note in blocks:
                if "70 (รับโอน)" in head:
                    pl = re.search(r"PL ([\d.,]+)", head)
                    want = parse_money(pl.group(1)) if pl else Decimal(0)
                    if dr != want or doc not in main_value:
                        bad.append(f"{fn}#{ex} {doc} ฝั่งรับโอนลง {dr} แต่ผลต่าง PL ในหัวคือ {want}")
                    if dr and ("ครบในแถว" in note or f"คู่ปรับ PL {dr:,.2f}" not in note or f"คู่โอนหลัก {main_value.get(doc, 0):,.2f}" not in note):
                        bad.append(f"{fn}#{ex} {doc} หมายเหตุไม่ตรงกับคู่ปรับ PL {dr}")
            if ex == "ex-26" and fn == "itemcalcstandardcost.html" and "ใบโอนนี้ไม่มีคู่ปรับ PL" not in plain(body):
                bad.append(f"{fn}#{ex} ไม่ได้แยกว่าวิธีมาตรฐานไม่มีคู่ปรับ PL")
    if Decimal(-380) + 1000 - 20 != 600 or Decimal(-380) + 1100 - 60 != 660:
        bad.append("ยอด WH02 ข้อ 26 คำนวณไม่ตรง")
    return bad


def check_wip_scope():
    """4. WIP สุทธิจากคู่บัญชีจริง ถ้าไม่เป็นศูนย์ต้องบอกขอบเขต ห้ามเติมยอดให้ลงตัว"""
    bad = []
    rule = plain(element_by_id(read_doc("accounting/periodclose.html"), "wip-reconcile"))
    for need in ("WIP ยกมา", "ค่าแรงทางตรง", "ค่าใช้จ่ายการผลิต", "ห้ามเติมยอด"):
        if need not in rule:
            bad.append(f"accounting/periodclose.html#wip-reconcile ไม่ระบุ: {need}")
    for fn in COST_FILES:
        for ex, _, body in cost_articles(fn):
            net = sum((dr - cr for _, lines, _ in gl_blocks(body) for acc, dr, cr in lines if "งานระหว่างทำ" in acc), Decimal(0))
            if ex == "ex-30" and net != (Decimal(-56) if "standard" in fn else Decimal(-50)):
                bad.append(f"{fn}#{ex} WIP สุทธิเปลี่ยนเป็น {net} โดยไม่มีหลักฐานใหม่")
            if net:
                note = plain(element_by_id(body, "ex-30-wip"))
                for need in (f"สุทธิเครดิต {-net:,.2f} บาท", "ไม่ได้ให้", "ห้ามเติมยอด"):
                    if need not in note:
                        bad.append(f"{fn}#{ex} WIP ไม่ลงตัว {net} แต่ไม่มีหมายเหตุ: {need}")
    return bad


def goes_negative(attrs, body):
    """ยอดติดลบที่ระดับคำนวณจริง: รวมบริษัทหรือรายคลังตาม wh-mode และรายล็อต/Serial เมื่อตารางหลักระบุเลขไว้"""
    for tbl in re.findall(r"<table\b[^>]*>.*?</table>", body, re.S):
        rows = list(table_rows(tbl))
        if not rows or not rows[0] or not rows[0][0].startswith("ลำดับ"):
            continue
        head, running = rows[0], defaultdict(Decimal)

        def col(*names):
            return next((i for i, h in enumerate(head) if any(re.match(n, h) for n in names)), None)

        c_in, c_out, c_qty = col("เข้า"), col("ออก"), col(r"จำนวน(?! ?คงเหลือ)")
        c_wh, c_lot, c_bal = col("คลัง"), col("เลข LOT", "หมายเลข Serial"), col("จำนวน ?คงเหลือ", "คงเหลือ")
        if c_in is None and c_qty is None:
            raise ValueError(f"ไม่รู้จักหัวตาราง {head}")
        for r in rows[1:]:
            if len(r) != len(head):
                continue
            if c_in is not None:
                qty = (first_number(r[c_in]) or Decimal(0)) - (first_number(r[c_out]) or Decimal(0))
            else:
                qty = first_number(r[c_qty]) or Decimal(0)
            wh = r[c_wh].split("/")[0].strip() if attrs["wh-mode"] == "sep" else ""
            moves = {(wh, ""): qty}
            if c_lot is not None:
                split = [(lot, int(n.replace(",", ""))) for lot, n in re.findall(r"(\S+) × ([\d,]+)", r[c_lot])]
                if split and sum(n for _, n in split) != abs(qty):
                    raise ValueError(f"จำนวนรายล็อตไม่ครบ {r}")
                for lot, n in split or [(r[c_lot], abs(qty))]:
                    moves[(wh, lot)] = Decimal(n).copy_sign(qty)
            for k, change in moves.items():
                running[k] += change
            shown = first_number(r[c_bal]) if c_bal is not None and "คลัง" not in r[c_bal] else None
            if any(running[k] < 0 for k in moves) or (shown is not None and shown < 0):
                return True
    return False


def check_negative_filter():
    """5. ตัวอย่างที่ติดลบจริงต้องมีป้าย neg และเลขบนปุ่มต้องตรงกับแถวที่กรองได้จริง"""
    bad, meta, pills = [], {}, {}
    for fn in COST_FILES:
        for ex, attrs, body in cost_articles(fn):
            meta[(fn, ex)] = attrs
            tagged = "neg" in attrs["features"].split()
            tags = plain(re.search(r'<div class="case-tags">(.*?)</div>', body, re.S).group(1))
            pills[(fn, ex)] = [p for p in NEG_PILLS if p in tags]
            if goes_negative(attrs, body) and not (tagged and any(p in tags for p in NEG_STOCK_PILLS)):
                bad.append(f"{fn}#{ex} ยอดติดลบจริงแต่ไม่มี neg หรือป้ายติดลบ")
            if tagged != (len(pills[(fn, ex)]) == 1):
                bad.append(f"{fn}#{ex} ป้ายติดลบไม่ตรงกับ data-features")
    uc = read_doc("costing/itemcalcusecases.html")
    rows = []
    for m in re.finditer(r"<tr\s+(data-item-type=[^>]*)>(.*?)</tr>", uc, re.S):
        a = dict(re.findall(r'data-([a-z-]+)="([^"]*)"', m.group(1)))
        fn, ex = re.search(r'href="([\w.]+)#(ex-\d+)"', m.group(2)).groups()
        rows.append((fn, ex, a))
        want, text = pills[(fn, ex)], plain(m.group(2))
        if want != [p for p in NEG_PILLS if p in text] or want != [p for p in NEG_PILLS if p.lower() in a["search"]] \
                or bool(want) != ("neg" in a["features"].split()) or bool(want) != ("neg" in a["search"].split()):
            bad.append(f"usecases {fn}#{ex} ป้ายหรือ data-search ติดลบไม่ตรงกับต้นฉบับ")
    if len(meta) != 223 or len(rows) != 223:
        bad.append(f"จำนวนตัวอย่าง {len(meta)} สารบัญ {len(rows)} ต้องเป็น 223")
    bars = {"ucItemBar": lambda a, v: v in a["item-type"].split(), "ucCostBar": lambda a, v: a["cost-type"] == v,
            "ucWhBar": lambda a, v: a["wh-mode"] == v.replace("all-wh", "all"), "ucFeatBar": lambda a, v: v in a["features"].split()}
    for bar, hit in bars.items():
        for v, label in re.findall(r'data-v="([^"]+)">([^<]+)<', element_by_id(uc, bar)):
            shown = re.search(r"\((\d+)\)$", label)
            count = len(rows) if v == "all" else sum(hit(a, v) for _, _, a in rows)
            if shown and int(shown.group(1)) != count:
                bad.append(f"usecases ปุ่ม {label} แต่กรองได้ {count}")
    std = {ex for fn, ex, a in rows if a["cost-type"] == "std" and a["wh-mode"] == "sep" and "neg" in a["features"].split()}
    neg_total = sum("neg" in a["features"].split() for _, _, a in rows)
    if std != {"ex-22", "ex-23", "ex-26"} or neg_total != 80:
        bad.append(f"ตัวกรองติดลบ {neg_total} กรณี มาตรฐานแยกคลัง {sorted(std)} ต้องเป็น 80 และ ex-22, ex-23, ex-26")
    return bad


def check_sales_flow():
    """6. ผังขายแยกเส้นทางตามเงื่อนไข และยอดรายบิลคำนวณซ้ำได้"""
    txt = read_doc("flow/so.html")
    bad, routes = [], {}
    for m in re.finditer(r'<div class="flow-route" data-route="([\w-]+)">.*?<div class="flow-nodes">(.*?)</div>', txt, re.S):
        routes[m.group(1)] = [plain(n) for n in re.split(r'<span class="flow-arrow"[^>]*>→</span>', m.group(2))]
    order = {
        "deposit": ["รับเงินล่วงหน้า/มัดจำ", "ขายสินค้า/บริการ", "ตัดเงินมัดจำ"],
        "cash": ["ขายสด", "รับเงินในบิล"],
        "credit-billing": ["ขายเชื่อ", "เกิดลูกหนี้", "วางบิล", "รับชำระ"],
        "credit-direct": ["ขายเชื่อ", "เกิดลูกหนี้", "รับชำระ"],
        "return": ["บิลขายเดิม", "รับคืน/ลดหนี้"],
        "debit": ["บิลขายเดิม", "เพิ่มหนี้"],
        "cancel": ["เอกสารต้นทาง", "ยกเลิก"],
    }
    for name, want in order.items():
        got = routes.get(name, [])
        if len(got) != len(want) or any(w not in g for w, g in zip(want, got)):
            bad.append(f"flow/so.html เส้นทาง {name}: พบ {got} ต้องเป็น {want}")
    if "สด / มัดจำ / คืน / ยกเลิก" in plain(txt):
        bad.append("flow/so.html ผังยังรวมขายสด มัดจำ คืน ยกเลิก ไว้หลังวางบิล")
    collect = plain(element_by_id(txt, "collect"))
    if "ลดลงตามจำนวนเงินที่รับ" in collect or "ยอดที่จัดสรรให้บิลนั้น" not in collect:
        bad.append("flow/so.html#collect ต้องลดลูกหนี้ตามยอดที่จัดสรรให้บิลนั้น")

    rows = {}
    for r in table_rows(txt):
        doc = re.search(r"SI-EX-H09-H10|(?:SI|ST|SA|ED)-\d{8}", r[1]) if len(r) == 5 else None
        if doc:
            rows[doc.group(0)] = r
    amount = {k: parse_money(r[3]) for k, r in rows.items()}
    for doc, ref in (("ED-26110001", "SI-26110002"), ("ST-26110001", "SI-EX-H09-H10"), ("SA-26110001", "SI-EX-H09-H10")):
        if doc not in rows or ref not in rows[doc][2] or "AR001" not in rows[doc][2] or "AR001" not in rows[ref][2]:
            bad.append(f"flow/so.html {doc} ต้องอ้าง {ref} ของลูกค้าเดียวกัน")
    cent = Decimal("0.01")

    def with_vat(base):
        return base + (base * 7 / 100).quantize(cent, ROUND_HALF_UP)

    bill, back, more = with_vat(Decimal(2 * 150 * 95) / 100), with_vat(Decimal(150 * 95) / 100), with_vat(Decimal(20 * 95) / 100)
    want = {"SI-26110002": with_vat(Decimal(300)), "SI-26110001": with_vat(Decimal(150)), "ED-26110001": with_vat(Decimal(300)),
            "SI-EX-H09-H10": bill, "ST-26110001": back, "SA-26110001": more}
    for doc, value in want.items():
        if amount.get(doc) != value:
            bad.append(f"flow/so.html {doc} ยอด {amount.get(doc)} ต้องเป็น {value}")
    chain = [bill, bill - back, bill - back + more]
    if chain != [Decimal("304.95"), Decimal("152.47"), Decimal("172.80")]:
        bad.append(f"ยอดค้างรายบิลคำนวณได้ {chain}")
    for doc, left in (("ST-26110001", "ค้าง 152.47"), ("SA-26110001", "ค้าง 172.80"), ("ED-26110001", "ค้าง 0.00")):
        if left not in rows.get(doc, [""])[-1]:
            bad.append(f"flow/so.html {doc} ไม่แสดง {left}")
    return bad


def check_booking_scope():
    """7. สูตรจองรวมกับตามที่เก็บเป็นคนละโหมด คืนยอดจองได้เฉพาะบรรทัดที่อ้างจริง"""
    txt = read_doc(STOCK_DOC)
    bad = []
    rule = plain(element_by_id(txt, "booking-scope"))
    for need in ("ยังรวมจำนวนจองที่ใบขายใหม่ใบนี้อ้าง", "MIN(จำนวนที่ขอ, จำนวนจองที่เหลือของบรรทัดที่อ้าง)", "doc_ref_type = 2",
                 "ref_row = line_number", "ควบคุมแยกคลัง ใช้สูตรเดียวกับตามที่เก็บ", "เลือกใช้สูตรเดียวตามการตั้งค่า"):
        if need not in rule:
            bad.append(f"{STOCK_DOC}#booking-scope ไม่ระบุ: {need}")
    seen = {}
    num = r"(-?\d+)"
    for r in table_rows(element_by_id(txt, "booking-scope-cases")):
        if len(r) != 5 or not re.search(r"\d", r[2]):
            continue
        ref = re.search(r"doc_ref_type = (\d)(?: · ref_row (ตรง|ไม่ตรง) · บรรทัดจองเหลือ (\d+))?", r[1])
        whole = re.fullmatch(rf"{num} - {num} - {num} = {num} (พอ|ไม่พอ)", r[2])
        shelf = re.fullmatch(rf"{num} - \({num} - {num}\) - {num} = {num} (พอ|ไม่พอ)", r[3])
        if not whole or not shelf:
            bad.append(f"{STOCK_DOC}#booking-scope-cases รูปแบบสูตรอ่านไม่ได้: {r}")
            continue
        on_hand, booked, ask, res = map(Decimal, whole.groups()[:4])
        s_hand, s_booked, credit, s_ask, s_res = map(Decimal, shelf.groups()[:5])
        want = min(s_ask, Decimal(ref.group(3))) if ref and ref.group(1) == "2" and ref.group(2) == "ตรง" else Decimal(0)
        ok = (res == on_hand - booked - ask and s_res == s_hand - (s_booked - credit) - s_ask and credit == want and ask == s_ask
              and whole.group(5) == ("ไม่พอ" if res < 0 else "พอ") and shelf.group(6) == ("ไม่พอ" if s_res < 0 else "พอ"))
        if not ok:
            bad.append(f"{STOCK_DOC}#booking-scope-cases คำนวณไม่ตรง: {r}")
        seen[r[0]] = (res, s_res)
    for name, want in (("อ้างจองครบ", (-10, 0)), ("ไม่อ้างจอง", (-10, -10)), ("อ้างบางส่วน", None), ("ขอเกินจองที่อ้าง", None),
                       ("บรรทัดอ้างอิงไม่ตรง", None), ("อ้างใบสั่งขาย", None), ("จองอยู่คนละที่เก็บ", None)):
        hit = [v for k, v in seen.items() if k.startswith(name)]
        if not hit or (want and hit[0] != want):
            bad.append(f"{STOCK_DOC}#booking-scope-cases ขาดหรือผิดกรณี {name}: {hit}")
    return bad


def check_partial_purchase():
    """ตรวจยอดค้างรับและสต็อกจากตารางในสเปกทีละขั้น"""
    ref = "flow/po.html#partial-example"
    page, anchor = ref.split("#")
    example = element_by_id(read_doc(page), anchor)
    rows = list(table_rows(example))
    if len(rows) != 7 or rows[0] != ["รายการ", "จำนวน", "ค้างรับ", "ในคลัง"]:
        return [f"{ref} ตารางขาดขั้นหรือหัวคอลัมน์ไม่ตรง"]
    for row in rows[1:]:
        if len(row) != 4 or not all(re.fullmatch(r"[0-9]+", cell) for cell in row[1:]):
            return [f"{ref} อ่านจำนวนไม่ได้: {row}"]

    order, first, cancel, bill, second, bill2 = (Decimal(row[1]) for row in rows[1:])
    left = order - first - cancel
    if min(first, cancel, left) <= 0 or (bill, second, bill2) != (first, left, second):
        return [f"{ref} ตรวจจำนวนรับ ยกเลิก และตั้งหนี้แต่ละครั้ง: {rows[1:]}"]
    formula = re.search(r"<code>(.*?)</code>", example, re.S)
    if not formula or plain(formula.group(1)) != f"{order} - {first} - {cancel} = {left}":
        return [f"{ref} สูตรค้างรับหลังยกเลิกไม่ตรงกับตาราง"]

    expected = [
        ("สั่งซื้อ", order, Decimal(0)),
        ("รับครั้งแรก", order - first, first),
        ("ยกเลิกบางส่วน", left, first),
        ("ตั้งหนี้จากใบรับแรก", left, first),
        ("รับครั้งที่สอง", Decimal(0), first + second),
        ("ตั้งหนี้จากใบรับที่สอง", Decimal(0), first + second),
    ]
    for row, (name, pending, stock) in zip(rows[1:], expected):
        if (row[0], Decimal(row[2]), Decimal(row[3])) != (name, pending, stock):
            return [f"{ref} {name} ควรค้างรับ {pending} ในคลัง {stock} พบ {row}"]
    return []


def check_locked_serial_return():
    """ตรวจตัวอย่างคืนเบิกบางส่วนที่ปัดทุนต่อชิ้นก่อนคูณแล้วจะได้ยอดผิด"""
    page = "costing/itemcalcindex.html"
    case = plain(element_by_id(read_doc(page), "return-locked-issue"))
    ref = f"{page}#return-locked-issue"
    if not all(x in case for x in ("Serial", "trans_flag 56", "trans_flag 58",
                                   "issue_return_real_cost = true", "เลขเครื่องเดิม")):
        return [f"{ref} ตรวจใบเบิก ใบคืน ตัวเลือก และเลขเครื่อง"]
    formula = re.search(r"(\d+\.\d{2}) ÷ (\d+) × (\d+) = (\d+\.\d{2})", case)
    if not formula:
        return [f"{ref} ขาดสูตรยอดล็อก ÷ จำนวนเบิก × จำนวนคืน"]
    locked, issued, returned, amount = map(Decimal, formula.groups())
    if not 0 < returned < issued or locked <= 0:
        return [f"{ref} ต้องเป็นตัวอย่างคืนบางส่วนจากยอดล็อกที่มากกว่าศูนย์"]
    cents = Decimal("0.01")
    expected = (locked * returned / issued).quantize(cents, rounding=ROUND_HALF_UP)
    if amount != expected:
        return [f"{ref} ทุนรับคืนควรเป็น {expected} พบ {amount}"]
    if amount == (locked / issued).quantize(cents, rounding=ROUND_HALF_UP) * returned:
        return [f"{ref} ตัวอย่างแยกการปัดระหว่างทางกับปัดยอดสุดท้ายไม่ได้"]
    return []


def check_document_datetime():
    """อ่านตัวอย่างวันที่และเวลาที่แยกช่อง แล้วตรวจการแปลงข้ามปีของสาขา"""
    ref = "overview/rules.html#date-time"
    rule = element_by_id(read_doc("overview/rules.html"), "date-time")
    errors = []
    if not all(f"<code>{name}</code>" in rule for name in ("doc_date", "doc_time")):
        errors.append(f"{ref} ต้องแยก doc_date และ doc_time ของเอกสาร")
    for text in ("เอกสารทุกใบ", "แยกเป็น 2 ฟิลด์", "ไม่บันทึกเอกสาร", "00:00"):
        if text not in plain(rule):
            errors.append(f"{ref} ไม่พบเกณฑ์ {text}")
    example = plain(element_by_id(rule, "doc-time-example"))
    local = re.search(r"(\d{2}/\d{2}/\d{4}) เวลา (\d{2}:\d{2})", example)
    stored = re.search(r"doc_date = (\d{4}-\d{2}-\d{2}) และ doc_time = (\d{2}:\d{2})", example)
    if not local or not stored or "UTC+7" not in example:
        return errors + [f"{ref} ตัวอย่างต้องมีคู่วันและเวลาของสาขาและ UTC"]
    try:
        local_dt = datetime.strptime(" ".join(local.groups()), "%d/%m/%Y %H:%M")
        stored_dt = datetime.fromisoformat("T".join(stored.groups()))
    except ValueError:
        return errors + [f"{ref} ตัวอย่างมีวันที่หรือเวลาไม่ถูกต้อง"]
    branch = timezone(timedelta(hours=7))
    expected = local_dt.replace(tzinfo=branch).astimezone(timezone.utc)
    if local_dt.year == stored_dt.year or stored_dt.replace(tzinfo=timezone.utc) != expected:
        errors.append(f"{ref} ตัวอย่างข้ามปีควรเก็บวันที่ {expected:%Y-%m-%d} เวลา {expected:%H:%M}")
    return errors


def check_document_change_times():
    """เวลาเพิ่มคงเดิม เวลาแก้ไขเปลี่ยนเมื่อบันทึกสำเร็จ และทั้งสองค่าเป็น UTC"""
    ref = "overview/rules.html#document-change-times"
    rules = read_doc("overview/rules.html")
    protection = plain(element_by_id(rules, "rebuild-raw-data"))
    if not all(term in protection for term in ("ห้ามแก้", "ข้อมูลดิบ", "Rebuild", "เขียนเฉพาะผลลัพธ์")):
        return ["overview/rules.html#rule-database ตรวจข้อห้ามเขียนทับข้อมูลดิบเมื่อประมวลผลใหม่"]
    example = element_by_id(rules, "document-change-times")
    fields = ("date_time_create", "date_time_last_update", "datetimezone", "UTC+0")
    if not all(f"<code>{name}</code>" in example for name in fields):
        return [f"{ref} ตรวจฟิลด์วันเวลาเพิ่มและแก้ไขล่าสุด"]
    actions = ("สร้าง", "แก้ไข", "บันทึกไม่สำเร็จ", "Rebuild")
    rows = list(table_rows(example))
    if len(rows) != 1 + len(actions) or any(len(row) != 3 for row in rows):
        return [f"{ref} ตรวจตัวอย่างสร้าง แก้ไข บันทึกไม่สำเร็จ และ Rebuild"]
    branch = timezone(timedelta(hours=7))
    created = updated = None
    for row, action in zip(rows[1:], actions):
        if not row[0].startswith(action):
            return [f"{ref} ไม่พบขั้น {action}"]
        try:
            local = datetime.strptime(row[0].removeprefix(action).strip(), "%d/%m/%Y %H:%M")
            actual = tuple(datetime.fromisoformat(x.replace("Z", "+00:00")) for x in row[1:])
        except ValueError:
            return [f"{ref} อ่านวันเวลาของขั้น {action} ไม่ได้"]
        event = local.replace(tzinfo=branch).astimezone(timezone.utc)
        if action == "สร้าง":
            created = updated = event
        elif action == "แก้ไข":
            updated = event
        if any(x.utcoffset() != timedelta(0) for x in actual) or actual != (created, updated):
            return [f"{ref} {action} ตรวจเวลาเพิ่มและแก้ไขล่าสุดใน UTC+0"]
    return []


def check_pos_inbox():
    page = "accounting/periodclose.html"
    post = element_by_id(read_doc(page), "pos-late-post")
    labels = ("รอประมวลผล", "ลงบัญชีแล้ว", "ค้างหรือส่งไม่ผ่าน")
    errors = []
    post_text = plain(post)
    for status, label in enumerate(labels):
        if f"status = {status} {label}" not in post_text:
            errors.append(f"{page}#pos-late-post ตรวจ pos_bill_inbox.status = {status} {label}")
    for text in ("pos_bill_inbox", "payload.doc_date", "doc_time", "bill_guid", "#pos-late-vat",
                 "so.html#full-invoice-late-bill"):
        if text not in post:
            errors.append(f"{page}#pos-late-post ไม่พบ {text}")
    if not re.search(r"ขาดวันหรือเวลาขาย[^.]*?status = 2", post_text):
        errors.append(f"{page}#pos-late-post บิลที่ขาดวันหรือเวลาขายต้องค้าง")
    invoice = plain(element_by_id(read_doc("flow/so.html"), "full-invoice-time"))
    if "วันที่และเวลาขายบนใบอย่างย่อเดิม" not in invoice:
        errors.append("flow/so.html#full-invoice-time ตรวจวันและเวลาต้นทางของใบเต็มรูป")
    queue = plain(element_by_id(post, "pos-pending-period"))
    if not all(s in queue for s in ("งวดปิด", "status = 2", "เปิดงวด", "ไม่ตัดสต็อก", "ไม่ลง GL")):
        errors.append(f"{page}#pos-pending-period ตรวจรับเข้าคิวเมื่อยังลงบัญชีไม่ได้")
    copy = plain(element_by_id(read_doc("flow/so.html"), "full-invoice-period"))
    if not all(s in copy for s in ("ไม่ตรวจสถานะงวด", "is_doc_copy = 1", "ไม่ลง GL ซ้ำ")):
        errors.append("flow/so.html#full-invoice-period ตรวจข้อยกเว้นของใบเต็มรูป")
    return errors


def check_branch_cogs():
    """ยอดต้นงวดและปลายงวดสองสาขาตรงกับบริษัท และ JV สมดุลรายสาขา"""
    ref = "accounting/periodclose.html#cogs-by-branch-example"
    page, anchor = ref.split("#")
    rows = list(table_rows(element_by_id(read_doc(page), anchor)))
    if len(rows) < 4 or any(len(row) != 4 for row in rows):
        return [f"{ref} ไม่พบตารางเดบิตและเครดิตแยกสาขา"]
    amounts = defaultdict(Decimal)
    opening = closing = debit = credit = Decimal("0")
    for branch, name, dr, cr in rows[1:-1]:
        left, right = parse_money(dr), parse_money(cr)
        if not branch or left is None or right is None or min(left, right) != 0 or left == right:
            return [f"{ref} ตรวจสาขาและยอดในบรรทัด {branch} {name}"]
        amounts[branch] += left - right
        debit += left
        credit += right
        if "ต้นงวด" in name:
            opening += right
        if "ปลายงวด" in name:
            closing += left
    if len(amounts) != 2 or any(amounts.values()):
        return [f"{ref} ผลต่างเดบิตกับเครดิตรายสาขา {dict(amounts)}"]
    if (opening, closing) != (Decimal("50000.00"), Decimal("60000.00")):
        return [f"{ref} ยอดต้นงวด {opening} หรือปลายงวด {closing} ไม่ตรงตัวอย่าง 5.1A"]
    if (debit, credit) != tuple(map(parse_money, rows[-1][2:])):
        return [f"{ref} ยอดรวมทั้งใบควรเป็นเดบิต {debit} เครดิต {credit}"]
    return []


PERIOD_PAGE = "accounting/periodclose.html"
REPORT_PAGE = "accounting/financial-statements.html"


def example_date(text):
    """วันที่ในตัวอย่างงวดใช้ พ.ศ. แปลงเป็น ค.ศ. ก่อนตรวจวันสิ้นเดือนและปีอธิกสุรทิน"""
    day, month, year = map(int, text.split("/"))
    return date(year - 543, month, day)


def check_fiscal_periods():
    """อ่านตารางจริง ตรวจเดือนแรกไม่เต็มเดือน การขึ้นปีใหม่ และการต่อรอบข้ามปี"""
    ref = f"{PERIOD_PAGE}#fiscal-example"
    page = read_doc(PERIOD_PAGE)
    rule = plain(element_by_id(page, "account-period-overlap"))
    for term in ("ไม่จำกัดปี", "สร้างงวดรายเดือน", "ทับกัน", "เลขงวดซ้ำ", "งวดใหม่เริ่มเปิด"):
        if term not in rule:
            return [f"{PERIOD_PAGE}#account-period-overlap ขาดเงื่อนไข {term}"]
    rows = list(table_rows(element_by_id(page, "fiscal-example")))[1:]
    if len(rows) != 7 or any(len(r) != 4 for r in rows):
        return [f"{ref} ต้องเห็น 5 งวดแรกและอีก 2 ปีเต็ม"]
    cursor = date(2026, 8, 15)
    for pos, (year, label, start, end) in enumerate(rows):
        try:
            first, last = example_date(start), example_date(end)
        except ValueError:
            return [f"{ref} วันเริ่มหรือสิ้นสุดผิดที่ปี {year} งวด {label}"]
        months = 1 if pos < 5 else 12
        number = str(pos + 1) if months == 1 else "1–12"
        if (year, label, first) != (str(cursor.year + 543), number, cursor):
            return [f"{ref} ตรวจเลขงวดและวันต่อเนื่องที่ {year} งวด {label}"]
        for _ in range(months):
            cursor = (cursor.replace(day=28) + timedelta(days=4)).replace(day=1)
        if last + timedelta(days=1) != cursor:
            return [f"{ref} ปี {year} งวด {label} สิ้นสุดผิดวัน"]
    off_year = plain(element_by_id(page, "fiscal-off-calendar"))
    try:
        dates = [example_date(s) for s in re.findall(r"\d{2}/\d{2}/\d{4}", off_year)]
    except ValueError:
        return [f"{ref} ตรวจวันที่รอบข้ามปีและวันอธิกสุรทิน"]
    if dates != [date(2027, 8, 1), date(2028, 7, 31), date(2028, 2, 29), date(2028, 8, 1)]:
        return [f"{ref} ตรวจตัวอย่างปีที่สิ้นสุดในเดือนกรกฎาคม"]
    return []


def check_period_controls():
    """ตรวจขอบงวดปิดทั้งวันที่เดิมและวันที่ใหม่ รวมถึงกรณีไม่มีงวด"""
    page = read_doc(PERIOD_PAGE)
    ref = f"{PERIOD_PAGE}#period-controls"
    controls = plain(element_by_id(page, "period-controls"))
    for term in ("เปิดงวด", "ปิดงวด", "แจ้งเตือน", "ไม่บันทึก", "ไม่พบงวด", "ก่อนบันทึก", "API"):
        if term not in controls:
            return [f"{ref} ไม่พบ {term}"]
    rows = list(table_rows(element_by_id(page, "period-save-cases")))[1:]
    if not rows or any(len(r) != 3 for r in rows):
        return [f"{ref} ไม่พบตารางทดสอบวันเดิมและวันใหม่"]
    start, end = date(2026, 9, 1), date(2026, 9, 30)
    seen = set()
    for old, new, actual in rows:
        try:
            dates = [example_date(s) for s in (old, new) if s != "–"]
        except ValueError:
            return [f"{ref} อ่านวันที่ {old} หรือ {new} ไม่ได้"]
        if not dates or new == "–":
            return [f"{ref} ไม่ระบุวันที่จะบันทึก"]
        if any(d < date(2026, 8, 15) or d > date(2028, 12, 31) for d in dates):
            expected = "ไม่พบงวด"
        elif any(start <= d <= end for d in dates):
            expected = "งวดปิด"
        else:
            expected = "บันทึกได้"
        if actual != expected:
            return [f"{ref} {old} → {new} ควรเป็น {expected}"]
        seen.add((old, new))
    test_dates = ("14/08/2569", "31/08/2569", "01/09/2569", "30/09/2569", "01/10/2569", "01/01/2572")
    required = {("–", day) for day in test_dates}
    required.update({("31/08/2569", "01/09/2569"), ("30/09/2569", "01/10/2569")})
    if required - seen:
        return [f"{ref} ขาดกรณี {sorted(required - seen)}"]
    return []


def check_financial_statements():
    """คำนวณจากรายการรายเดือนด้วย Decimal แยกยอดเคลื่อนไหวออกจากยอด ณ วันสิ้นงวด"""
    ref = f"{REPORT_PAGE}#statement-example"
    if not (ROOT / REPORT_PAGE).is_file():
        return [f"{ref} ไม่พบหน้าสเปกงบการเงิน"]
    report = read_doc(REPORT_PAGE)
    rows = list(table_rows(element_by_id(report, "statement-example")))[1:]
    if len(rows) != 12 or any(len(r) != 4 for r in rows):
        return [f"{ref} ตรวจจำนวนแถวและคอลัมน์ของตัวอย่าง"]
    values = [tuple(map(parse_money, row[1:])) for row in rows]
    if any(n is None or not n.is_finite() for row in values for n in row):
        return [f"{ref} ตัวเลขในตัวอย่างไม่ถูกต้อง"]
    cash = ar = equity = Decimal("0")
    for col in range(2):
        capital, sale, credit, collect, paid = (row[col] for row in values[:5])
        revenue, operating = sale + credit, sale + collect - paid
        profit = revenue - paid
        brought = cash
        cash += capital + operating
        ar += credit - collect
        equity += capital + profit
        expected = (revenue, profit, operating, brought, cash, ar, equity)
        if tuple(row[col] for row in values[5:]) != expected or cash + ar != equity:
            return [f"{ref} ตรวจงบเดือนที่ {col + 1} ควรได้ {expected}"]
    for row, (first, second, total) in zip(rows, values):
        if "ต้นงวด" in row[0]:
            expected = first
        elif "ปลายงวด" in row[0]:
            expected = second
        else:
            expected = first + second
        if total != expected:
            return [f"{ref} {row[0]} คอลัมน์สะสมหรือยอด ณ วันสิ้นงวดควรเป็น {expected}"]
    trial = first_number(plain(element_by_id(report, "trial-example-total")))
    debit = cash + ar + values[4][2]
    credit = values[0][2] + values[5][2]
    if debit != credit or debit != trial:
        return [f"{ref} งบทดลองก่อนปิดปี เดบิต {debit} เครดิต {credit} ตัวอย่าง {trial}"]
    return []


def check_statement_scope():
    """ตรวจแบบงบของกิจการทั้งห้าประเภท รวมถึงข้อยกเว้นและช่วงเวลาเปรียบเทียบ"""
    if not (ROOT / REPORT_PAGE).is_file():
        return [f"{REPORT_PAGE} ไม่พบสเปกการเลือกแบบงบ"]
    report = read_doc(REPORT_PAGE)
    forms = list(table_rows(element_by_id(report, "dbd-forms")))[1:]
    names = ("ห้างหุ้นส่วนจดทะเบียน", "บริษัทจำกัด", "บริษัทมหาชนจำกัด", "กฎหมายต่างประเทศ", "กิจการร่วมค้า")
    if len(forms) != len(names) or any(len(r) != 2 for r in forms):
        return [f"{REPORT_PAGE}#dbd-forms ตรวจตารางแบบ 1 ถึง 5"]
    for i, (row, name) in enumerate(zip(forms, names), 1):
        if row[0] != str(i) or name not in row[1]:
            return [f"{REPORT_PAGE}#dbd-forms ตรวจประเภทกิจการสำหรับแบบ {i}"]
    for anchor, terms in (
        ("statement-forms", ("NPAEs", "PAEs", "แบบ 3", "กฎหมายเฉพาะ", "www.dbd.go.th")),
        ("statement-periods", ("YTD", "ไตรมาส", "งวดก่อน", "15/08/2569", "01/01/2570")),
        ("statement-types", ("งบทดลอง", "งบฐานะการเงิน", "งบกำไรขาดทุน", "งบกระแสเงินสด", "งบการเปลี่ยนแปลงส่วนของเจ้าของ", "หมายเหตุประกอบงบการเงิน")),
        ("statement-design", ("ผังบัญชี", "แผนก", "สาขา", "เอกสารต้นทาง", "#rebuild-raw-data")),
    ):
        box = element_by_id(report, anchor)
        for term in terms:
            if term not in box:
                return [f"{REPORT_PAGE}#{anchor} ไม่พบ {term}"]
    return []


def check_payroll_limits():
    """ตรวจเพดานแต่ละช่วงและตัวอย่างปัดเงินสมทบรายคนตามมาตรา 46"""
    section = element_by_id(read_doc("accounting/other-tasks.html"), "payroll")
    where = "accounting/other-tasks.html#payroll"
    rows = list(table_rows(section))[1:]
    limits = (("2568", 15000), ("2569–2571", 17500), ("2572–2574", 20000), ("2575 เป็นต้นไป", 23000))
    if "ratchakitcha.soc.go.th/documents/98728.pdf" not in section or "ยังไม่เห็นประกาศ" in section:
        return [f"{where} ตรวจแหล่งอ้างอิงกฎกระทรวง พ.ศ. 2568"]
    if len(rows) != len(limits) or "5%" not in section:
        return [f"{where} ตรวจช่วงปีและอัตราของตัวอย่าง"]
    rate = Decimal("0.05")
    for row, (years, cap) in zip(rows, limits):
        if len(row) < 3 or row[0] != years or parse_money(row[1]) != cap or parse_money(row[2]) != cap * rate:
            return [f"{where} ตรวจฐานและยอดสมทบสูงสุดปี {years}"]
    contribution = Decimal("1650") * rate
    rounded = contribution.quantize(Decimal("1"), rounding=ROUND_HALF_UP)
    if f"1,650.00 × 5% = {contribution:.2f} บาท ปัดเป็น {rounded:.2f} บาท" not in plain(section):
        return [f"{where} ตรวจการปัดเงินสมทบครึ่งบาทรายคน"]
    return []


REGRESSIONS = [
    ("FEFO วันหมดอายุว่าง", check_fefo_null_last),
    ("ปิดสถานะรายสินค้า", check_doc_success),
    ("GL รับโอนข้อ 26", check_transfer_gl),
    ("ขอบเขต WIP ข้อ 30", check_wip_scope),
    ("ตัวกรองติดลบ", check_negative_filter),
    ("ผังและยอดงานขาย", check_sales_flow),
    ("ขอบเขตสูตรจอง", check_booking_scope),
    ("ยอดรับและยกเลิกบางส่วน", check_partial_purchase),
    ("ทุนคืนเบิก Serial จากใบเบิกล็อกทุน", check_locked_serial_return),
    ("สถานะบิล POS", check_pos_inbox),
    ("ต้นทุนขายแยกสาขา", check_branch_cogs),
    ("วันที่และเวลาเอกสาร", check_document_datetime),
    ("วันเวลาเพิ่ม แก้ไขล่าสุด และการคงข้อมูลเดิมเมื่อ Rebuild", check_document_change_times),
    ("ปีบัญชีแรกและการต่อปี", check_fiscal_periods),
    ("เปิดปิดงวดและตรวจวันก่อนบันทึก", check_period_controls),
    ("แบบงบและช่วงเวลาเปรียบเทียบ", check_statement_scope),
    ("กระทบยอดงบการเงินรายเดือนและสะสม", check_financial_statements),
    ("เพดานและการปัดเงินสมทบรายคน", check_payroll_limits),
]


def check_skill_links(id_sets):
    """ตรวจทางเข้าจากกฎโปรเจกต์และลิงก์จาก Skill กลับมาหาสเปก"""
    folder = ".agents/skills/bc-spec-kit"
    skill = f"{folder}/SKILL.md"
    ui = f"{folder}/agents/openai.yaml"
    missing = [file for file in (skill, ui, "AGENTS.md") if not (ROOT / file).is_file()]
    if missing:
        return [f"ไม่พบ {file}" for file in missing]

    text = read_doc(skill)
    bad = []
    if skill not in read_doc("AGENTS.md") or "$bc-spec-kit" not in read_doc(ui):
        bad.append("ตรวจชื่อและที่อยู่ Skill ใน AGENTS.md และ agents/openai.yaml")
    topics = element_by_id(read_doc("index.html"), "topics")
    for entry in ("overview/rules.html#spec-driven", "overview/rules.html#ai-role", "overview/rules.html#ai-unclear"):
        if entry not in text or entry not in topics:
            bad.append(f"ตรวจลิงก์จาก Skill และสารบัญไปยัง {entry}")
    roles = plain(element_by_id(read_doc("overview/rules.html"), "ai-role"))
    for role in ("นักบัญชีไทย", "ผู้บริหารไทย", "โปรแกรมเมอร์", "นักออกแบบระบบ ERP", "นักทดสอบโปรแกรม ERP"):
        if role not in roles:
            bad.append(f"overview/rules.html#ai-role ขาดบทบาท {role}")
    for page, anchor in sorted(set(re.findall(r"([\w/-]+\.html)#([\w-]+)", text))):
        if anchor not in id_sets.get(page, set()):
            bad.append(f"{skill} อ้างหัวข้อที่ไม่มี {page}#{anchor}")
    return bad


def check_ai_guidance(parsed):
    """ทุกช่องทางต้องชี้ไปยังคำแนะนำสำหรับ AI ฉบับเดียวกัน"""
    target = "overview/rules.html#ai-unclear"
    errors = []
    rule = element_by_id(read_doc("overview/rules.html"), "ai-unclear")
    notice = plain(element_by_id(rule, "ai-reader"))
    if not all(t in notice for t in ("เฉพาะสเปกชุดนี้", "ห้ามค้นข้อมูลภายนอก", "Prompt", "ลุงจืด")):
        errors.append(f"{target} ตรวจข้อกำหนดเมื่อข้อมูลขาดหรือมีข้อสงสัย")
    if not element_by_id(rule, "ai-question"):
        errors.append(f"{target} ไม่พบตัวอย่าง Prompt")
    for path in ("README.md", "AGENTS.md"):
        if not (ROOT / path).is_file() or target not in read_doc(path):
            errors.append(f"{path} ต้องอ้าง {target}")
    labels = set()
    for rel, (text, _) in parsed.items():
        links = re.findall(r'<a class="ai-guide" href="([^"]+)">([^<]+)</a>', text)
        dest = "#ai-unclear" if rel == "overview/rules.html" else ("" if rel == "index.html" else "../") + target
        if len(links) != 1 or links[0][0] != dest or "Prompt" not in links[0][1]:
            errors.append(f"{rel} ตรวจลิงก์วิธีถามลุงจืด")
        else:
            labels.add(links[0][1])
    if len(labels) > 1:
        errors.append("ข้อความลิงก์สำหรับ AI ไม่ตรงกันทุกหน้า")
    return errors


def main():
    fails = []

    # 1. Python syntax check (in-memory, no __pycache__)
    for py_name in ("preview.py", "read_docs.py"):
        py_path = ROOT / py_name
        if py_path.exists():
            try:
                compile(read_text(py_path), py_name, "exec")
                print(f"[1] {py_name} syntax: PASS")
            except SyntaxError as e:
                fails.append(f"{py_name} syntax error: {e}")

    # 2. HTML links, anchors, duplicate IDs, dead assets, orphan pages
    html_files = list(iter_files({".html"}))
    parsed = {}
    dup_ids = []
    used_assets = set()
    linked_from_index = set()

    for f in html_files:
        rel = f.relative_to(ROOT).as_posix()
        txt = read_text(f)
        p = DocParser()
        p.feed(txt)
        parsed[rel] = (txt, p)
        for k in sorted(set(p.ids)):
            if p.ids.count(k) > 1:
                dup_ids.append(f"{rel}#{k}")

    id_sets = {rel: set(p.ids) for rel, (_, p) in parsed.items()}
    broken = []
    for rel, (_, p) in parsed.items():
        base = (ROOT / rel).parent
        for h in p.hrefs:
            if h.startswith(("http://", "https://", "mailto:", "tel:", "javascript:")):
                continue
            path_part, _, frag = h.partition("#")
            if path_part == "":
                target_rel = rel
            else:
                tp = (base / path_part).resolve()
                if not tp.exists() or not tp.is_relative_to(ROOT):
                    broken.append(f"{rel} -> {h} (MISSING_FILE)")
                    continue
                target_rel = tp.relative_to(ROOT).as_posix()
                if rel == "index.html":
                    linked_from_index.add(target_rel)
            if frag and target_rel in id_sets and frag not in id_sets[target_rel]:
                broken.append(f"{rel} -> {h} (MISSING_ID)")
        for s in p.srcs:
            if s.startswith(("http://", "https://", "data:")):
                continue
            tp = (base / s.split("?")[0].split("#")[0]).resolve()
            if not tp.exists() or not tp.is_relative_to(ROOT):
                broken.append(f"{rel} -> {s} (MISSING_ASSET)")
            else:
                used_assets.add(tp.relative_to(ROOT).as_posix())

    all_assets = {f.relative_to(ROOT).as_posix() for f in iter_files({".js", ".css"})}
    dead_assets = sorted(all_assets - used_assets)
    all_non_index = {f.relative_to(ROOT).as_posix() for f in html_files if f.name != "index.html"}
    orphan_pages = sorted(all_non_index - linked_from_index)

    if dup_ids or broken or dead_assets or orphan_pages:
        fails.append(f"HTML integrity: dup={dup_ids[:5]} broken={broken[:5]} dead={dead_assets} orphan={orphan_pages}")
    print(f"[2] HTML={len(html_files)}, dup_ids={len(dup_ids)}, broken={len(broken)}, dead_assets={len(dead_assets)}, orphan_pages={len(orphan_pages)}")

    # 3. GL table balance (Dr == Cr), B001-B166 consistency, and usecase tag sync
    gl_cnt = gl_bad = 0
    b_prices = defaultdict(set)
    art_meta = {}

    for fn in COST_FILES:
        txt = read_doc(f"costing/{fn}")
        for m in re.finditer(r'<article\s+id="(ex-\d+)"([^>]*)>', txt):
            art_meta[(fn, m.group(1))] = dict(re.findall(r'(data-[a-z-]+)="([^"]*)"', m.group(2)))
        for m in re.finditer(r'data-gl-bill="([^"]+)"\s+data-gl-exercise="(B\d{3})', txt):
            b_prices[m.group(2)].add(m.group(1))
        for tbl in re.finditer(r'<table class="gl-entry-tbl">.*?</table>', txt, re.S):
            for tb in re.finditer(r"<tbody>(.*?)</tbody>", tbl.group(0), re.S):
                gl_cnt += 1
                per_dr = per_cr = perp_dr = perp_cr = Decimal("0")
                ok = True
                for tr in re.findall(r"<tr>(.*?)</tr>", tb.group(1), re.S):
                    if "<th" in tr or 'colspan="6"' in tr:
                        continue
                    tds = re.findall(r"<td([^>]*)>(.*?)</td>", tr, re.S)
                    vals = []
                    for attrs, content in tds[2:]:
                        if 'colspan="2"' in attrs:
                            vals.extend([Decimal("0"), Decimal("0")])
                        else:
                            v = parse_money(content)
                            if v is None:
                                ok = False
                                vals.append(Decimal("0"))
                            else:
                                vals.append(v)
                    if len(vals) == 4:
                        per_dr += vals[0]
                        per_cr += vals[1]
                        perp_dr += vals[2]
                        perp_cr += vals[3]
                if ok and (per_dr != per_cr or perp_dr != perp_cr):
                    gl_bad += 1

    b_bad = [b for b, vals in b_prices.items() if len(vals) > 1]
    uc_txt = read_doc("costing/itemcalcusecases.html")
    uc_cnt = uc_bad = 0
    for m in re.finditer(r'<tr\s+(data-item-type=[^>]*)>(.*?)</tr>', uc_txt, re.S):
        uc_cnt += 1
        ra = dict(re.findall(r'(data-[a-z-]+)="([^"]*)"', m.group(1)))
        lm = re.search(r'href="(itemcalc[a-z]+\.html)#(ex-\d+)"', m.group(2))
        ta = art_meta.get((lm.group(1), lm.group(2))) if lm else None
        if not ta or any(
            " ".join(sorted(ra.get(k, "").split())) != " ".join(sorted(ta.get(k, "").split()))
            for k in ("data-item-type", "data-cost-type", "data-wh-mode", "data-features")
        ):
            uc_bad += 1

    if gl_bad or b_bad or uc_bad:
        fails.append(f"Costing audit: gl_bad={gl_bad}, b_bad={b_bad[:5]}, uc_bad={uc_bad}")
    print(f"[3] GL entries={gl_cnt} (bad={gl_bad}), B-codes={len(b_prices)} (bad={len(b_bad)}), usecases={uc_cnt} (bad={uc_bad})")

    # 4. Menu codes: every code used in index/flow must be named somewhere
    #    (index.html#trans-flags row, flow menu heading, bold "code name", or guide title)
    flow_files = ("flow/po.html", "flow/so.html", "flow/inventory.html")
    pages = {rel: read_doc(rel) for rel in ("index.html",) + flow_files}
    sec = re.search(r'<section id="trans-flags".*?</section>', pages["index.html"], re.S)
    sec_txt = re.sub(r"<[^>]+>", "\n", sec.group(0)) if sec else ""
    menu_flags = {}
    menu_bad = []
    for item in re.split(r"[·\n]", sec_txt):
        m = re.match(r"\s*([1-9]\d{3})\s+(.+?)\s*→\s*(\d+)", item)
        if m:
            if m.group(1) in menu_flags:
                menu_bad.append(f"index.html:{m.group(1)} duplicate row")
            menu_flags[m.group(1)] = m.group(3)
        elif re.match(r"\s*[1-9]\d{3}\s", item):
            menu_bad.append(f"index.html:unreadable row {item.strip()[:40]}")
    if not menu_flags:
        menu_bad.append("index.html:trans-flags has no menu rows")

    known_menus = set(menu_flags)
    menu_names = {}
    for rel in flow_files:
        known_menus |= set(re.findall(r'<span class="menu">(\d{4})</span>', pages[rel]))
        known_menus |= set(re.findall(r"<b>([1-9]\d{3})\s+[ก-๙]", pages[rel]))
        for code, name in re.findall(r'<h3[^>]*><span class="menu">(\d{4})</span>\s*([^<]+)', pages[rel]):
            menu_names.setdefault(code, set()).add(name.strip())
    for p in iter_files({".html"}):
        known_menus |= set(re.findall(r"<h1[^>]*>[^<]*\(เมนู (\d{4})\)</h1>", read_text(p)))
    menu_bad += [f"{c}: {sorted(n)}" for c, n in menu_names.items() if len(n) > 1]

    missing_menus = []
    for rel, txt in pages.items():
        codes = re.findall(r"<b>\(?([1-9]\d{3})\b", txt) + re.findall(r"เมนู\s*(?:<[^>]+>)?\s*([1-9]\d{3})\b", txt)
        missing_menus += [f"{rel}:{c}" for c in sorted(set(codes) - known_menus)]

    if menu_bad or missing_menus:
        fails.append(f"Menu codes: bad={menu_bad[:5]} missing_menus={missing_menus[:5]}")
    print(f"[4] Menu codes: trans-flags={len(menu_flags)}, known={len(known_menus)}, bad={len(menu_bad)}, missing_menus={len(missing_menus)}")

    # 5. Banned legacy / contradiction patterns
    banned = {
        "gl-dropdown": r"gl-dropdown",
        "roundHalfEven": r"roundHalfEven",
        "cost_warehouse": r"cost_warehouse",
        "hidden_cost_1_exclude_vat": r"hidden_cost_1_exclude_vat",
        "SMLCM": r"SML\s*CM|SMLCM",
        "PR_2": r"PR\s*#2|draft-flags",
        "unconfirmed_BC": r"ยังไม่ยืนยันบน BC",
        "legacy_Q": r"\bQ(?:13|15|17|18|19|45|47|49)\b",
        "item_type_ne_5": r"item_type\s*(?:&lt;&gt;|!=)\s*5",
        "LOT_FIFO": r"LOT FIFO",
        "14_311_type1": r"14 และ 311 ประเภท 1",
        "periodic_101_103": r"ข้าม Action 101/103|ข้าม Action 101 และ 103",
        "typo_tee_jai": r"ทีจ่าย",
        "obsolete_period_gate": r"checkOpenPeriod|doc_date\s*(?:&gt;|&lt;=?|>|<=?)\s*lock_date|ต้องปลดล็อกงวด",
        "unrestricted_period": r"ทำรายการได้ทุกงวด|ไม่มีการล็อกหรือปลดล็อกงวด|ระบบไม่ปิดงวด ไม่สร้าง|ไม่มีขั้นปลดล็อก|คำสั่งตรวจ Flow.*ทางเดียว ทุกงวด",
        "raw_utc_date_filter": r"date_begin\s*(?:&lt;|<)=\s*doc_date\b|กรอง <code>doc_date</code> ตามช่วงเวลา",
        "ai_fill_gaps": r"(?:ให้|ต้อง)ตรวจจากฐานข้อมูลจริง|ให้ตรวจโครงสร้าง(?:ตาราง)?จริงและขอชื่อ|ไม่ต้องให้เจ้าของเลือกกฎ",
        "forced_close": r"ปิดครั้งเดียวทั้งบริษัทใน JV|ปิดต้นทุนขายครั้งเดียวทั้งบริษัท|กลับรายการอัตโนมัติ|Period Close Wizard",
        "removed_spec": r"spec\.html",
    }
    banned_hits = []
    for label, pat in banned.items():
        rx = re.compile(pat)
        hits = []
        for f in iter_files({".html", ".js", ".py"}):
            if f.name == "check_docs.py":
                continue
            txt = read_text(f, "replace")
            if not rx.search(txt):  # ไม่พบทั้งไฟล์ จึงไม่ต้องไล่ทีละบรรทัด
                continue
            for i, ln in enumerate(txt.splitlines(), 1):
                if rx.search(ln):
                    hits.append(f"{f.relative_to(ROOT).as_posix()}:{i}")
        if hits:
            banned_hits.append(f"{label}={hits[:3]}")
    if banned_hits:
        fails.append(f"Banned patterns: {banned_hits}")
    print(f"[5] Banned patterns ({len(banned)} rules): {'PASS (0)' if not banned_hits else f'FAIL {banned_hits}'}")

    # 6. Option boolean vs int consistency
    opts = [
        "cost_by_wh", "ignore_all_case", "cn_actual_cost", "issue_return_real_cost",
        "finishgoods_cost_auto", "find_lot_auto", "inbound_first", "inventory_gl_post", "is_lock_cost",
    ]
    mixed_opts = []
    for opt in opts:
        vals = set()
        rx = re.compile(r"\b" + opt + r"\s*=\s*(true|false|\d+)")
        for f in html_files:
            for m in rx.finditer(read_text(f)):
                vals.add(m.group(1))
        if ("true" in vals or "false" in vals) and ("0" in vals or "1" in vals):
            mixed_opts.append(f"{opt}={sorted(vals)}")
    if mixed_opts:
        fails.append(f"Mixed bool/int options: {mixed_opts}")
    print(f"[6] Option bool/int consistency: {'PASS' if not mixed_opts else f'FAIL {mixed_opts}'}")

    # 7. Regression
    for no, (name, check) in enumerate(REGRESSIONS, 1):
        found = check()
        fails.extend(f"7.{no} {name}: {x}" for x in found)
        print(f"[7.{no}] {name}: {'PASS' if not found else f'FAIL ({len(found)})'}")

    skill_errors = check_skill_links(id_sets)
    fails.extend(skill_errors)
    print(f"[8] BC Spec Kit links: {'PASS' if not skill_errors else 'FAIL'}")

    ai_errors = check_ai_guidance(parsed)
    fails.extend(ai_errors)
    print(f"[9] AI reader guidance: {len(parsed)} pages, {'PASS' if not ai_errors else 'FAIL'}")

    if fails:
        print("\nFAIL:")
        for item in fails:
            print(" -", item)
        return 1
    print("\nPASS: ALL CHECKS PASSED (0 FAILURES)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
