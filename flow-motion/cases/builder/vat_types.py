"""The same case under the other VAT types. The price somebody typed stays, everything worked out from it changes.

Every amount of an example belongs to one of these classes:
  base    before VAT: goods bought, sales, expenses       tax    VAT, due or not due yet
  total   what is owed, paid or received                   held   withholding tax, a share of the base
  fixed   does not depend on the type: stock cost of what is sold, bank fees, payments made before the bill
A bill is worked out from the typed amount: with VAT inside the price, VAT comes first and the rest is the amount
before VAT, so both always add up to the net amount. The last line closes the entry. A payment follows the running
balance of what it settles. build_cases.py then checks the result like any other case (debit = credit, running balances)."""
import json
import re
from decimal import ROUND_HALF_UP, Decimal as D

OUT, IN, ZERO, NONE = "แยกนอก", "รวมใน", "ภาษีศูนย์", "ไม่กระทบภาษี"
ALL = (OUT, IN, ZERO, NONE)
GLOSS = {OUT: "ราคาที่พิมพ์ยังไม่รวมภาษี", IN: "ราคาที่พิมพ์รวมภาษีแล้ว",
         ZERO: "อัตราร้อยละ 0 แต่ยังเข้ารายงานภาษี", NONE: "ไม่คิดภาษีและไม่เข้ารายงานภาษี"}
TAXED = (OUT, IN)  # the story needs a tax invoice, so the types without VAT do not apply

# Cases that do not get the switch, and why
LEFT_OUT = {
    "tx-04": "เรื่องคือภาษีตามใบกำกับต่างจากสูตร 1 สตางค์ เปลี่ยนประเภทแล้วเรื่องหายไป",
    "tx-07": "เป็นการยื่นแบบภาษีช้า ไม่มีบิลให้เลือกประเภทภาษี",
    "tx-11": "เรื่องคือเศษสตางค์ของบิลรวมในโดยเฉพาะ",
    "pu-20": "บิลเดียวมีทั้งสินค้ามีภาษีและยกเว้นภาษี เรื่องคือการถอดภาษีของรวมใน",
    "pu-33": "เรื่องคือภาษีซื้อที่ขอคืนไม่ได้",
    "cl-01-2": "ไม่มีบิลซื้อขายในเรื่อง มีแค่ภาษีซื้อที่รอใบกำกับ",
}
SUBSET = {
    **dict.fromkeys(("tx-01", "tx-02", "tx-05", "tx-06", "tx-10", "sa-16", "sa-25", "pos-04", "cl-01-1", "pu-29"), TAXED),
}
# Stock cost that comes from a bill of the same example
FROM_BILL = {"pd-05": D(2000), "ic-08-1": D(3500), "ic-08-2": D(3500), "ic-08-3": D(3500), "ic-07-3": D(1200), "st-03": D(480)}
# Goods taken back at the average cost of that day: cost in the story -> (value before the purchase, the purchase, units back, units held)
AVERAGED = {"ic-03-2": {D(450): (5600, 7000, 5, 140)}, "sa-30-1": {D(140): (600, 800, 2, 20)}}
# Bills of the story that were made before step 1, by their price before VAT
EARLIER = {"sa-21": [1000], "ar-03-1": [20000], "ar-09": [10000], "tx-10": [10000], "pu-29": [10000], "pu-07": [10000],
           "gl-11": [200], "gl-01-1": [1000, 500], "tx-02": [1000], "sa-13-2": [], "sa-24-1": [2000]}
# Older documents: these balances are the same under every type
OLD_DEBT = {"ar-02": {"ลูกหนี้การค้า": 16050}, "ap-06": {"เจ้าหนี้การค้า": -10700}}

CENT = D("0.01")


def cents(x):
    return D(x).quantize(CENT, ROUND_HALF_UP)


def tax_in(x):
    return cents(D(x) * 7 / 107)


def tax_on(x):
    return cents(D(x) * 7 / 100)


def split(typed, kind):
    """(before VAT, VAT) of a typed amount."""
    typed = D(typed)
    if kind == OUT:
        return typed, tax_on(typed)
    if kind == IN:
        return typed - tax_in(typed), tax_in(typed)
    return typed, D(0)


def figure(x):
    x = D(x)
    return f"{x:,.0f}" if x == x.to_integral() else f"{x:,.2f}"


SALE = re.compile(r"^รายได้|^รับคืน|^ไม่พบผังบัญชี|^กำไรจากการจำหน่าย")
STOCK = re.compile(r"^(สินค้าคงเหลือ|ต้นทุนขาย|วัตถุดิบคงเหลือ|งานระหว่างทำ|สินค้าสำเร็จรูป)")
CLEARING = ("ต้นทุนขาย/ผลต่างต้นทุนปิดติดลบ", "สินค้าคงเหลือ (ปรับผลต่าง)")
TOTAL = re.compile(r"^(ลูกหนี้|เจ้าหนี้|เงินสด|เงินฝาก|เช็ค|บัตรเครดิต|พักรับเงิน|เงินรับผ่าน|ส่วนลดจ่าย|เงินรับล่วงหน้าจากลูกค้า|ค่ารับรอง)")
FIXED = re.compile(r"^เงิน(รับ|จ่าย)ล่วงหน้า$|^ค่าใช้จ่ายส่งเสริมการขาย|^เจ้าหนี้ฝากขาย|^สินทรัพย์ถาวร$|^ค่าเสื่อม|^บัตรเครดิตในมือ")


def klass(account, selling):
    if re.match(r"^ภาษี(ซื้อ|ขาย)", account):
        return "tax"
    if re.match(r"^ภาษี(ถูก)?หัก", account):
        return "held"
    if account.startswith("เงินมัดจำ"):
        return "deposit"
    if FIXED.match(account):
        return "fixed"
    if TOTAL.match(account):
        return "total"
    if account in CLEARING or STOCK.match(account) and selling:
        return "stock"
    return "base"


NAMES = ((r"^(สินค้าคงเหลือ|ซื้อสินค้า|วัตถุดิบ|ส่งคืนสินค้า)", "ทุน", True), (r"^เงินมัดจำจ่าย", "มัดจำ", True), (r"^เงินมัดจำรับ", "มัดจำ", False),
         (r"^รายได้จากการขาย|^รายได้เพิ่มหนี้ขาย", "ยอดขาย", False), (r"^รับคืน", "ยอดขาย", False),
         (r"^(รายได้|ไม่พบผังบัญชี)", "รายได้", False), (r"สินทรัพย์ถาวร", "ราคาทุน", True), (r"", "ค่าใช้จ่าย", True))


class Problem(Exception):
    pass


class Shift:
    """Works through one example for one VAT type."""

    def __init__(self, number, raw, kind, origin):
        self.number, self.raw, self.kind, self.origin = number, raw, kind, origin
        old = {a: D(x) for a, x in OLD_DEBT.get(number, {}).items()}
        self.was, self.now = dict(old), dict(old)  # running balance per account, as told and under this type
        self.seen = {}      # (class, amount as told) -> amount now
        self.sources = []   # (base as told, base now) of every bill
        self.step = {}      # the same as seen, for the step at hand
        self.bills = {}
        for price in EARLIER.get(number, []):
            self.learn(D(price), tax_on(price), *split(price, kind))
        if number == "ar-09":  # paid in two parts: VAT follows the money received so far, the last part takes the rest
            b, v = split(10000, kind)
            part = cents(v * 4000 / (b + v))
            self.seen.update({("total", D(4000)): D(4000), ("tax", D("261.68")): part,
                              ("total", D(6700)): b + v - 4000, ("tax", D("438.32")): v - part})

    def learn(self, b, v, new_b, new_v):
        self.seen.update({("base", b): new_b, ("tax", v): new_v, ("total", b + v): new_b + new_v})
        self.sources.append((b, new_b))
        held = cents(b * 3 / 100)
        self.seen.setdefault(("held", held), cents(new_b * 3 / 100))

    def typed(self, b, v):
        return b if self.origin == OUT else b + v

    def linked(self, x):
        mixed = AVERAGED.get(self.number, {}).get(abs(D(x)))
        if mixed:
            held, bought, back, units = mixed
            cost = cents((held + split(bought, self.kind)[0]) * back / units)
            return cost if x > 0 else -cost
        source = FROM_BILL.get(self.number)
        return cents(x * split(source, self.kind)[0] / source) if source else x

    # ---- one accounting record
    def record(self, record, n):
        """The record with new amounts. Both methods start from the same balances."""
        found, change = {}, None
        for method in ("perpetual", "periodic"):
            lines = [(ln["account"], (ln[method + "_dr"] or D(0)) - (ln[method + "_cr"] or D(0))) for ln in record["lines"]]
            lines = [(a, x) for a, x in lines if x]
            if lines:
                kinds, fresh = self.method(lines, n)
                found[method] = list(zip(lines, kinds, fresh))
                change = change or found[method]
        for (account, x), k, new in change or []:
            self.was[account] = self.was.get(account, D(0)) + x
            self.now[account] = self.now.get(account, D(0)) + new
            if k != "fixed":
                self.step[k, abs(x)] = self.seen[k, abs(x)] = abs(new)
        out = []
        for method, rows in found.items():
            for (account, x), _, new in rows:
                if not new:
                    continue
                if (new > 0) != (x > 0):
                    if not account.startswith("กำไรจากการจำหน่าย"):
                        raise Problem(f"step {n}: {account} changes side: {x} -> {new}")
                    account = account.replace("กำไรจาก", "ขาดทุนจาก")
                out.append((method, account, new))
        merged = []
        for method, account, new in out:
            key = f"{method}_{'dr' if new > 0 else 'cr'}"
            other = key.replace("perpetual", "periodic") if method == "perpetual" else key.replace("periodic", "perpetual")
            twin = next((m for m in merged if m["account"] == account and m[key] is None and m[other] is not None), None)
            if twin is None:
                twin = {"account": account, "periodic_dr": None, "periodic_cr": None, "perpetual_dr": None, "perpetual_cr": None}
                merged.append(twin)
            twin[key] = abs(new)
        order = {ln["account"]: i for i, ln in reversed(list(enumerate(record["lines"])))}
        merged.sort(key=lambda m: order.get(m["account"], len(order)))
        return {**record, "lines": merged}

    def method(self, lines, n):
        selling = any(SALE.match(a) for a, _ in lines) or not any(klass(a, False) in ("tax", "total") for a, _ in lines)
        kinds = [klass(a, selling) for a, _ in lines]
        fresh = [None] * len(lines)
        for i, ((_, x), k) in enumerate(zip(lines, kinds)):
            if k == "fixed":
                fresh[i] = x
            elif k == "stock":
                fresh[i] = self.linked(abs(x)) * (1 if x > 0 else -1)
        if kinds.count("tax") == 1 and ("base" in kinds or "deposit" in kinds):
            self.bill(lines, kinds, fresh, n)
        else:
            self.settle(lines, kinds, fresh)
        still = [i for i, x in enumerate(fresh) if x is None]
        left = -sum(x for x in fresh if x is not None)
        if len(still) > 1 or (left and not still):
            raise Problem(f"step {n}: cannot close the entry: {[(a, x, f) for (a, x), f in zip(lines, fresh)]}")
        if still:
            fresh[still[0]] = left
        return kinds, fresh

    def bill(self, lines, kinds, fresh, n):
        t = kinds.index("tax")
        side, vat = (1 if lines[t][1] > 0 else -1), abs(lines[t][1])
        size = [abs(x) for _, x in lines]
        totals = sorted((i for i, k in enumerate(kinds) if k == "total"), key=lambda i: -size[i])
        if any("การจำหน่ายสินทรัพย์" in a for a, _ in lines):  # the price of an asset is not a line: price = VAT / 7%
            price = cents(vat * 100 / 7)
            b, v = split(price, self.kind)
            fresh[t], fresh[totals[0]] = side * v, -side * (b + v)
            self.learn(price, vat, b, v)
            self.bills[n] = {"name": "ราคาขาย", "undo": False, "typed": price, "base": b, "vat": v, "off": D(0), "word": "", "held": D(0), "total": b + v}
            return
        goods = [i for i, k in enumerate(kinds) if k in ("base", "deposit") and (lines[i][1] > 0) == (side > 0)]
        used = [i for i, k in enumerate(kinds) if k == "deposit" and i not in goods]
        if not goods or any(k == "base" and i not in goods for i, k in enumerate(kinds)):
            raise Problem(f"step {n}: cannot read the bill {lines}")
        net, taken = sum(size[i] for i in goods), sum(size[i] for i in used)
        for i in used:
            account, x = lines[i]
            if self.was.get(account) != -x:
                raise Problem(f"step {n}: only part of a deposit is used")
            fresh[i] = -self.now[account]
        advance = sum(size[i] for i, k in enumerate(kinds) if k == "fixed" and "ล่วงหน้า" in lines[i][0])
        for taxable in (net - taken, net - taken - advance):
            if vat == (tax_on(taxable) if self.origin == OUT else tax_in(taxable + vat)):
                break
        else:
            raise Problem(f"step {n}: VAT {vat} is not 7% of the bill {lines}")
        new_vat = split(self.typed(taxable, vat), self.kind)[1]
        whole = split(self.typed(net, tax_on(net) if self.origin == OUT else vat), self.kind)[0]
        if self.kind == IN:  # VAT first, the rest is the amount before VAT: no difference against the net amount
            tax_paid = sum(size[i] - abs(fresh[i]) for i in used) if self.origin == OUT else D(0)
            whole = self.typed(net, vat) - new_vat - tax_paid
        fresh[t], rest = side * new_vat, whole
        for i in goods[:-1]:
            part = cents(whole * size[i] / net)
            fresh[i], rest = side * part, rest - part
        fresh[goods[-1]] = side * rest
        held = D(0)
        for i, k in enumerate(kinds):
            if k == "held":
                held = cents(whole * (size[i] / net).quantize(CENT))
                fresh[i] = held if lines[i][1] > 0 else -held
        for i in totals[1:]:  # a round sum of money stays as told, the biggest money line takes the difference
            fresh[i] = lines[i][1]
        if not taken and not advance:
            self.learn(net, vat, whole, new_vat)
        off = sum(abs(fresh[i]) for i in used) + advance
        name, debit = next((w, d) for pattern, w, d in NAMES if re.search(pattern, lines[goods[-1]][0]))
        self.bills.setdefault(n, {"name": name, "undo": (side > 0) != debit, "typed": self.typed(net, vat), "base": whole, "vat": new_vat,
                                  "off": off, "word": "มัดจำ" if taken else "ล่วงหน้า", "held": held, "total": whole + new_vat - off})

    def settle(self, lines, kinds, fresh):
        taxes = [i for i, k in enumerate(kinds) if k == "tax"]
        for i, ((account, x), k) in enumerate(zip(lines, kinds)):
            if fresh[i] is not None:
                continue
            sign = 1 if x > 0 else -1
            if self.was.get(account) and self.was[account] == -x:
                fresh[i] = -self.now[account]
            elif (k, abs(x)) in self.seen:
                fresh[i] = sign * self.seen[k, abs(x)]
            elif k == "held":
                rate = next((abs(x) / b for b, _ in self.sources if abs(x) in (cents(b * 3 / 100), cents(b * 5 / 100))), None)
                new = next((cents(new_b * abs(x) / b) for b, new_b in self.sources if rate and abs(x) / b == rate), abs(x))
                fresh[i] = sign * new
            elif k == "base" and not {"tax", "total"} & set(kinds):
                fresh[i] = x
        waiting = [i for i in taxes if "ยังไม่ถึงกำหนด" in lines[i][0]]
        if len(taxes) == 2 and len(waiting) == 1:  # VAT that waited becomes due, or the other way round
            due = next(i for i in taxes if i not in waiting)
            known = waiting[0] if fresh[waiting[0]] is not None else due
            if fresh[known] is not None:
                fresh[waiting[0] if known == due else due] = -fresh[known]
        still = sorted((i for i, x in enumerate(fresh) if x is None), key=lambda i: -abs(lines[i][1]))
        for i in still[1:]:
            fresh[i] = lines[i][1]

    # ---- the whole example
    def run(self, is_money, stay):
        raw = json.loads(json.dumps(self.raw, default=str), parse_float=D, parse_int=D)
        raw = restore(self.raw)
        old_way = "opening" in raw
        tiles = [("payable", "เจ้าหนี้", raw["opening"]["payable"]), ("money", "เงิน", raw["opening"]["money"])] if old_way else \
                [(m["key"], m["label"], m.get("opening")) for m in raw["measures"] if is_money(m["key"], m["label"], self.number)]
        was = {k: o for k, _, o in tiles}
        now = {}
        for k, label, o in tiles:
            now[k] = self.opening(label, o) if isinstance(o, D) and self.number in EARLIER and self.number not in stay else o
            if old_way:
                raw["opening"][k] = now[k]
            else:
                next(m for m in raw["measures"] if m["key"] == k)["opening"] = now[k]
        records = {}
        for e in raw["entries"]:
            records.setdefault(e["doc_no"], []).append(e)
        numbers, done, fresh = [], set(), []
        for n, s in enumerate(raw["steps"], 1):
            self.step = {}
            doc = s["doc_no"]
            waits = any(x["doc_no"] == doc and x["doc_name"].startswith("ประมวลผล") for x in raw["steps"]) and not s["doc_name"].startswith("ประมวลผล")
            if doc not in done and not waits:
                done.add(doc)
                fresh += [self.record(e, n) for e in records.get(doc, [])]
            before = {(k, abs(was[k])): now[k] for k in was if isinstance(was[k], D)}
            if old_way:
                self.old_moves(s, was, now)
            else:
                for k, label, _ in tiles:
                    self.move(s, k, label, was, now, n)
            after = {("balance", abs(was[k])): abs(now[k]) for k in was if isinstance(was[k], D)}
            numbers.append({"step": dict(self.step), "seen": dict(self.seen), "balance": after, "before": {("balance", a): abs(v) for (_, a), v in before.items()}})
        raw["entries"] = fresh + [e for d, es in records.items() if d not in done for e in es]
        return raw, numbers

    def opening(self, label, x):
        for k in (self.kind_of(label), "total", "tax", "base", "held"):
            if (k, abs(x)) in self.seen:
                return self.seen[k, abs(x)] * (1 if x >= 0 else -1)
        return x

    @staticmethod
    def kind_of(label):
        if re.match(r"ภาษี(ซื้อ|ขาย)", label):
            return "tax"
        if re.search(r"หัก ณ ที่จ่าย|^ยอดนำส่ง ภ", label):
            return "held"
        if re.match(r"มูลค่า(สต็อก|สินค้า|ชิ้น)|ต้นทุน", label):
            return "stock"
        return "base" if re.search(r"รายได้(?!ค้าง)|ค่าใช้จ่าย|ค่าไฟ|ที่ไม่มีผังบัญชี", label) else "total"

    def amount(self, label, x, old, new):
        """A movement of x on a balance that stood at old and stands at new."""
        size, sign = abs(x), 1 if x > 0 else -1
        kind = self.kind_of(label)
        if (kind, size) in self.step:
            return sign * self.step[kind, size]
        if old and x == -old:
            return -new
        for k in ("total", "tax", "base", "held", "stock"):
            if (k, size) in self.step:
                return sign * self.step[k, size]
        if (kind, size) in self.seen:
            return sign * self.seen[kind, size]
        for account, balance in self.was.items():
            if balance and abs(balance) == size and klass(account, True) == kind:
                return sign * abs(self.now[account])
        return x

    def move(self, s, key, label, was, now, n):
        mv = (s.get("moves") or {}).get(key)
        if mv is None or "ราคาบนบรรทัด" in label:
            return
        i, o, z = mv.get("in"), mv.get("out"), mv.get("balance")
        if not all(v is None or isinstance(v, D) for v in (i, o, z)):
            return
        if i and o:  # both ways in one step, such as a stock value that comes in and is written off
            mv.update({"in": self.amount(label, i, D(0), D(0)), "out": self.amount(label, o, D(0), D(0))})
            was[key], now[key] = was[key] + i - o, now[key] + mv["in"] - mv["out"]
            mv["balance"] = now[key]
            return
        by = (i or D(0)) - (o or D(0))
        if was[key] is None:
            raise Problem(f"step {n}: {label} has no opening balance")
        new = self.amount(label, by, was[key], now[key]) if by else D(0)
        if by:
            self.step.setdefault((self.kind_of(label), abs(by)), abs(new))
        was[key], now[key] = was[key] + by, now[key] + new
        mv.update({"in": new if new > 0 else None, "out": -new if new < 0 else None, "balance": now[key]})
        if not new:
            mv.update({"in": None, "out": None})

    def old_moves(self, s, was, now):
        for key, up, down in (("payable", "debt_add", "debt_less"), ("money", "money_in", "money_out")):
            by = (s[up] or D(0)) - (s[down] or D(0))
            if by:
                new = self.amount("เจ้าหนี้", by, was[key], now[key])
                self.step.setdefault(("total", abs(by)), abs(new))
                was[key], now[key] = was[key] + by, now[key] + new
                s[up], s[down] = (new, None) if new > 0 else (None, -new)
            if key == "payable" and s["debt_balance"] is not None:
                s["debt_balance"] = now[key]
        if s["vat"]:
            s["vat"] = self.amount("ภาษีซื้อ", s["vat"], D(0), D(0))


def restore(x):
    """A deep copy that keeps the decimals."""
    if isinstance(x, dict):
        return {k: restore(v) for k, v in x.items()}
    return [restore(v) for v in x] if isinstance(x, list) else x


def result_of(bill, kind, doc_name):
    """What a bill comes to, in one line."""
    f, name = figure, bill["name"]
    if bill["undo"]:
        name = f"ลด{name}" if name != "มัดจำ" else "คืนมัดจำ"
    if doc_name.startswith("ยกเลิก"):
        name = f"ยกเลิก{bill['name']}" if bill["undo"] else f"{bill['name']}กลับมา"
    off = f" − {bill['word']} {f(bill['off'])}" if bill["off"] else ""
    paid = f" หัก ณ ที่จ่าย {f(bill['held'])} เหลือ {f(bill['total'] - bill['held'])} บาท" if bill["held"] else ""
    if bill["vat"]:
        return f"{name} {f(bill['base'])} + ภาษี {f(bill['vat'])}{off} = {f(bill['total'])} บาท{paid}"
    note = "ภาษี 0 แต่เข้ารายงานภาษี" if kind == ZERO else "ไม่เข้ารายงานภาษี"
    return f"{name} {f(bill['base'])}{off}{f' = ' + f(bill['total']) if off else ''} บาท {note}{paid}"


MONEY = re.compile(r"(?<![\d,./-])(\d[\d,]*(?:\.\d+)?)(?= บาท| \+| =| หัก| ถูก| จาก| และ| เหลือ|\)|$| ต้อง| ภาษี)")


def retold(words, tables):
    """The text with the new amounts, and the changed amounts it could not place."""
    def swap(m):
        before = words[:m.start()]
        x = D(m[1].replace(",", ""))
        if re.search(r"ละ $", before):
            return m[0]
        order = ("tax", "total", "balance", "base", "held", "stock") if re.search(r"ภาษี(ซื้อ|ขาย)? $", before) else ("total", "balance", "base", "held", "tax", "stock")
        for table in tables:
            for k in order:
                if (k, x) in table:
                    return figure(table[k, x])
        return m[0]
    return MONEY.sub(swap, words)


def neutral(words, bill, told):
    """What was done, without the amounts that depend on the type. told: the changed amounts in this text."""
    out = re.sub(r"\s*\((?:รวม)?ภาษี [\d,.]+\)", "", words)
    typed = f"ราคาที่พิมพ์ {figure(bill['typed'])} บาท" if bill else ""
    out = re.sub(r"[\d,.]+ \+ ภาษี [\d,.]+(?: = [\d,.]+)?(?: บาท)?", typed, out, count=1)
    if out == words or not typed or typed not in out:
        spots = [m for m in MONEY.finditer(out) if D(m[1].replace(",", "")) in told and not re.search(r"ละ $", out[:m.start()])]
        for m in reversed(spots):
            first = m is spots[0] and typed and typed not in out
            before = re.sub(r"(รวมภาษี|จำนวน|รวม|เหลือหนี้|เหลือ|ลดยอด|ภาษี)? ?$", "", out[:m.start()]).rstrip()
            out = f"{before} {typed if first else ''} {out[m.end():].removeprefix(' บาท').lstrip()}"
    return re.sub(r"\s+", " ", out).strip()


def load(path):
    rows = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        if line and not line.startswith("#"):
            number, *step, words = line.split("\t")
            rows[number, int(step[0]) if step else 0] = words
    return rows


class Variants:
    """Everything the animation needs to switch one example between the VAT types."""

    def __init__(self, here):
        self.words = {**load(here / "vat_stories.tsv"), **load(here / "vat_acts.tsv")}
        self.used = set()

    def types(self, number, list_id):
        if number in LEFT_OUT or list_id in LEFT_OUT:
            return ()
        return SUBSET.get(number, SUBSET.get(list_id, ALL))

    @staticmethod
    def origin(number):
        return IN if number.startswith("pos-") else OUT

    def make(self, number, list_id, raw, facts, is_money):
        """{type: (raw with new amounts, results, bills, checks)}, acts"""
        kinds, first = self.types(number, list_id), self.origin(number)
        told, made = set(), {}
        for kind in kinds:
            shift = Shift(number, raw, kind, first)
            new, tables = shift.run(is_money, ())
            made[kind] = (new, *self.texts(shift, raw, tables, facts, kind, self.figures(new)))
        probe = Shift(number, raw, OUT if first == IN else IN, first)
        _, tables = probe.run(is_money, ())
        told = {x for t in tables for table in t.values() for (_, x), new in table.items() if x != new}
        acts = [self.word(number, 0)]
        for n, fact in enumerate(facts, 1):
            bill = probe.bills.get(n)
            old = {D(m[1].replace(",", "")) for m in MONEY.finditer(fact)}
            words = self.word(number, n, None) or (neutral(fact, bill, old if bill else old & told) if not raw["steps"][n - 1]["doc_name"].startswith("ใบสั่ง") else fact)
            acts.append("โอนจ่ายผู้ขาย" if words == "โอนจ่าย" else words)
        return made, acts

    def word(self, number, n, default=""):
        if (number, n) in self.words:
            self.used.add((number, n))
            return self.words[number, n]
        if default is None:
            return None
        raise Problem(f"vat_stories.tsv has no story for {number}")

    @staticmethod
    def figures(raw):
        """Every figure of the example under one type: entries, movements, balances and the typed opening."""
        def walk(x):
            if isinstance(x, D):
                yield abs(x).normalize()
            elif isinstance(x, (dict, list)):
                for v in x.values() if isinstance(x, dict) else x:
                    yield from walk(v)
        return set(walk([raw["steps"], raw["entries"], raw.get("opening"), raw.get("measures")]))

    def texts(self, shift, raw, tables, facts, kind, real):
        results, bills, past = [], [], []
        for n, (fact, step) in enumerate(zip(facts, raw["steps"]), 1):
            at = tables[n - 1]
            bill = shift.bills.get(n)
            coming = [tables[n]["step"]] if n < len(tables) and not at["step"] else []
            if bill:
                results.append(result_of(bill, kind, step["doc_name"]))
                count = re.search(r"([\d,]+) [ก-๙]+ @ ([\d,]+) บาท", step["detail"] or "")
                sum_ = [D(x.replace(",", "")) for x in count.groups()] if count else [0, 0]
                bills.append({"typed": f"{bill['typed']:.2f}", "type": kind, "count": f"{count[1]} × {sum_[1]:,.2f}" if sum_[0] * sum_[1] == bill["typed"] else ""})
            else:
                words = fact if step["doc_name"].startswith("ใบสั่ง") else retold(fact, [at["step"], at["balance"], at["before"], *coming, *reversed(past), at["seen"]])
                results.append(words.replace("รวมภาษี ", "") if kind in (ZERO, NONE) else words)
                bills.append(None)
            past.append(at["balance"])
        changed = {x for t in tables for table in t.values() for (_, x), new in table.items() if x != new}
        checks = []
        for words in raw["expect"]:
            if kind == self.origin(shift.number):
                checks.append(words)
                continue
            new = retold(words, [tables[-1]["balance"], *reversed(past), tables[-1]["seen"]])
            left = {D(x.replace(",", "")) for x in re.findall(r"\d[\d,]*(?:\.\d+)?", new)} & {D(x.replace(",", "")) for x in re.findall(r"\d[\d,]*(?:\.\d+)?", words)} & {x for x in changed if x >= 7}
            made_up = [x for x in (D(x.replace(",", "")) for x in re.findall(r"\d[\d,]*(?:\.\d+)?", new)) if x >= 20 and x.normalize() not in real]
            if made_up or (kind == IN and shift.number.startswith("pu-") and re.search("มูลค่า|ต้นทุน|เฉลี่ย", new)):
                continue  # only what the figures of this type show; a stock value is not a total
            if not left and "7%" not in new and not (kind in (ZERO, NONE) and "ภาษี" in new) and not re.search(r"[−×÷+] ?\d", new):
                checks.append(new)
        return results, bills, checks or ["ยอดคงเหลือทุกช่องตรงกับรายการบัญชี และเดบิตเท่ากับเครดิตทุกขั้น"]
