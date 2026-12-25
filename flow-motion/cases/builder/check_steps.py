"""Check the step by step view of all 14 case pages against their source JSON.

Usage:  python -X utf8 -B check_steps.py [--pages DIR] [--data FILE] [--folder DIR] [--script FILE]

The expected figures are worked out here from the source data, without the generator's own
balance code. walk_steps.cjs then presses through the real player and reports what it shows.
Compared: every tile at every step (forward, back and arrow keys), old value and change in the
caption, the accounting of the step, every movement and balance written in the table, and the
last step against the closing row. The pages must also equal a fresh build.
"""
import html
import json
import re
import subprocess
import sys
import tempfile
from decimal import Decimal
from pathlib import Path

import build_cases  # only for the source id -> case id mapping

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
ARGS = dict(zip(sys.argv[1::2], sys.argv[2::2]))
PAGES = Path(ARGS.get("--pages", REPO / "flow"))  # folder with the 14 pages
DATA = Path(ARGS.get("--data", HERE / "cases-purchase.json"))
FOLDER = Path(ARGS.get("--folder", HERE / "cases"))  # the other 13 data files
SCRIPT = Path(ARGS.get("--script", HERE / "flow-steps.js"))


def number(text):
    found = re.fullmatch(r"\+?(-?[\d,]+(?:\.\d+)?)", text)
    return Decimal(found[1].replace(",", "")) if found else None


NS = "ไม่ระบุ"  # as written in the data
UNSTATED = "ยังไม่ระบุ"  # as the reader sees it
SIGN = {"": 1, "เพิ่ม": 1, "รับ": 1, "เข้า": 1, "ลด": -1, "จ่าย": -1, "ออก": -1}


def old_schema(case):
    """Purchasing file: [(label, kind, values after step 0..n, listed movement per step)]."""
    steps, opening = case["steps"], case["opening"]
    out = []
    for label, field, start in (("สต็อก", "stock_balance", "stock_qty"),
                                ("ค้างรับจากใบสั่งซื้อ", "on_order_balance", "on_order"),
                                ("เจ้าหนี้", "debt_balance", "payable")):
        values = [opening[start]] + [s[field] for s in steps]
        if any(values):
            out.append((label, "bal", values, [None] * len(values)))
    if any(s["money_in"] is not None or s["money_out"] is not None for s in steps):
        values = [opening["money"]]
        for s in steps:
            values.append(values[-1] + (s["money_in"] or 0) - (s["money_out"] or 0))
        out.append(("เงินสด / ธนาคาร", "bal", values, [None] * len(values)))
    if any(s["vat"] is not None for s in steps):
        out.append(("ภาษีซื้อ", "move", [None] + [s["vat"] for s in steps], [None] * (len(steps) + 1)))
    return out


def new_schema(case):
    """Other files: a balance stays until a step states another one."""
    out = []
    for m in case["measures"]:
        label, words = m["label"], None
        yes_no = re.search(r"\s*\(\s*1\s*=\s*(ได้|เปิด)\s*\)", label)
        if yes_no:
            label = label[:yes_no.start()]
            words = {Decimal(1): yes_no[1], Decimal(0): "ไม่" + yes_no[1]}
        label = re.sub(r"\s*\((จำนวน|บาท)\)", "", label)
        values, listed = [m.get("opening")], [None]
        for s in case["steps"]:
            mv = (s.get("moves") or {}).get(m["key"])
            listed.append(mv)
            if mv is None:
                values.append(values[-1])
                continue
            value = mv.get("balance")
            if value is None and values[0] is not None:  # not written: running sum of the movements
                value = values[-1] + (mv.get("in") or 0) - (mv.get("out") or 0)
            values.append(value)
        if words:
            values = [words.get(v, v) for v in values]
        out.append((label, "words" if words else "bal", values, listed))
    return out


def expected(case):
    return old_schema(case) if "opening" in case else new_schema(case)


def squash(text):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", text))).strip()


def shown_changes(row):
    """What the reader sees in the "อะไรเปลี่ยน" cell: [(label, [signed movements], balance or None)]."""
    out = []
    cell = re.search(r'<td class="fc-chg">(.*?)</td>', row, re.S)[1]
    for item in re.findall(r"<li[^>]*>(.*?)</li>", cell, re.S):
        label = squash(re.search(r'<span class="fc-m">(.*?)</span>', item, re.S)[1]).replace(" (บาท)", "")
        rest, _, balance = item.partition('<span class="fc-bal">')
        moves = []
        for text in re.findall(r'<b class="fc-delta[^"]*">(.*?)</b>', rest, re.S):
            text = squash(text)
            word, _, figure = text.rpartition(" ")
            if figure == UNSTATED:
                moves.append(None)
                continue
            amount = number(figure)
            if amount is None or word not in SIGN:
                raise SystemExit(f"cannot read the movement {text!r}")
            moves.append(SIGN[word] * amount)
        out.append((label, moves, re.sub(r"^เหลือ ", "", squash(balance)) if balance else None))
    return out


def check_table(want, changes, check):
    """Every movement and balance written in the table, against the source data."""
    for n, row in enumerate(changes, 1):
        left = list(row)
        for label, kind, values, _ in want:
            before, value = values[n - 1], values[n]
            line = next((x for x in left if x[0] == label), None)
            if line is None:
                same = not value if kind == "move" else value == before
                check(same, n, f"table leaves out {label}: {before} -> {value}")
                continue
            left.remove(line)
            _, moves, balance = line
            if kind == "move":
                check(sum(moves) == value, n, f"table moves {label} by {moves}, data says {value}")
                continue
            check(reading(kind, balance) == (value if stated(value) else NS), n,
                  f"table shows {label} {balance}, data says {value}")
            if kind == "bal" and moves and None not in moves and stated(before) and stated(value):
                check(sum(moves) == value - before, n, f"table moves {label} by {moves}, data {before} -> {value}")
        check(not left, n, f"table shows more than the data: {left}")


def table_facts(page):
    """{example number: (closing row, posting text per step, changes per step)} from the tables on the page."""
    out = {}
    for cid, body in re.findall(r'<article class="fc-case" id="([^"]+)"(.*?)</article>', page, re.S):
        for ex, table in re.findall(r'<div class="fc-ex"(?: id="([^"]+)")?(?: data-option="[^"]+")?>.*?<table class="fc-steps">(.*?)</table>',
                                    body, re.S):
            end = re.search(r'<tr class="fc-end">(.*?)</tr>', table, re.S)
            closing = {squash(a): squash(b) for a, b in re.findall(
                r'<li><span class="fc-m">(.*?)</span> <b>(.*?)</b></li>', end[1])} if end else {}
            posts, changes = [], []
            for row in re.findall(r'<tr[^>]*><td class="fc-do">(.*?)</tr>', table, re.S):
                cell = re.search(r'<span class="fc-cell-label">ลงบัญชี</span>(.*)</td>\s*$', row, re.S)
                posts.append(squash(cell[1]) if cell else "")
                changes.append(shown_changes(row))
            out[ex or cid] = (closing, posts, changes)
    return out


def reading(kind, text):
    """A tile or closing figure as data: a number, a yes/no word, or NS for unstated."""
    if text == UNSTATED:
        return NS
    return text if kind == "words" else number(text)


def stated(value):
    return value is not None and value != NS


def check_case(cid, case, walk, closing, posts, changes, bad):
    want = expected(case)
    last = len(case["steps"])
    seen = 0

    def check(ok, step, what):
        if not ok:
            bad.append(f"{cid} step {step}: {what}")

    check(len(changes) == last, "-", f"table has {len(changes)} steps, data has {last}")
    check_table(want, changes[:last], check)
    check(len(walk["forward"]) == last + 1, "-", f"player has {len(walk['forward']) - 1} steps, data has {last}")
    for name in ("backward", "keys"):
        check(walk[name] == walk["forward"], "-", f"{name} walk differs from the forward walk")
    check(walk["again"] == walk["forward"][0], 0, "restart differs from the first view")
    for n, view in enumerate(walk["forward"][:last + 1]):
        labels = [t["label"].replace(" (บาท)", "") for t in view["tiles"]]
        check(labels == [w[0] for w in want], n, f"tiles {labels}, expected {[w[0] for w in want]}")
        moved = unstated = False
        for (label, kind, values, listed), tile in zip(want, view["tiles"]):
            seen += 1
            value, state, caption = values[n], tile["state"], tile["caption"]
            if kind == "move":
                got = number(tile["value"])
                check(got == value, n, f"{label} shows {tile['value']}, data says {value}")
                moved |= bool(value)
                continue
            mv = listed[n]
            sides = [mv.get("in"), mv.get("out")] if mv else []
            before = values[n - 1] if n else value
            if not stated(value):
                unstated = True
                check(tile["value"] == UNSTATED, n, f"{label} is unstated but shows {tile['value']}")
                wanted = "q" if mv else "na"
                moved |= bool(mv)
                check(state == wanted, n, f"{label} unstated, state {state}, expected {wanted}")
                check("ไม่เปลี่ยน" not in caption, n, f"{label} unstated but reads as unchanged: {caption}")
                continue
            check(reading(kind, tile["value"]) == value, n, f"{label} shows {tile['value']}, data says {value}")
            if NS in sides:
                moved = True
                check(state == "q", n, f"{label} movement unstated, state {state}")
            elif not stated(before):
                if mv:
                    moved = True
                    check(state == "chg" and "ยอดก่อนขั้นนี้ไม่ได้บอก" in caption, n,
                          f"{label} first stated balance reads {state}: {caption}")
            elif value == before:
                check(state == "same", n, f"{label} is marked changed but is not")
                check(not n or "ไม่เปลี่ยน" in caption, n, f"{label} does not read as unchanged: {caption}")
            elif kind == "words":
                moved = True
                check(state == "chg" and caption == f"เดิม {before} เปลี่ยนเป็น {value}", n,
                      f"{label} caption {caption!r}, expected from {before} to {value}")
            else:
                moved = True
                up = value > before
                check(state == ("up" if up else "down"), n, f"{label} direction is {state}")
                found = re.fullmatch(r"เดิม (\S+) ([▲▼]) (.+)", caption)
                amounts = [number(t) for t in re.findall(r"[\d,]+(?:\.\d+)?", found[3])] if found else []
                both = [x for x in sides if x is not None]
                wanted = both if len(both) == 2 else [abs(value - before)]
                check(bool(found) and number(found[1]) == before and found[2] == ("▲" if up else "▼")
                      and amounts == wanted,
                      n, f"{label} caption {caption!r}, expected from {before} to {value}")
        if want:
            line = view["quiet"]
            check(bool(line) == (bool(n) and not moved), n, f"'nothing changed' line is {line!r}")
            if line and unstated:
                check(line != "ขั้นนี้ยอดไม่เปลี่ยน", n, "says nothing changed although a balance is unstated")
        if n:
            check(squash(view["post"]) == posts[n - 1] or not posts[n - 1], n, "accounting differs from the table")
    closed = {}
    for (label, kind, _, _), tile in zip(want, walk["forward"][-1]["tiles"]):
        if kind == "move":
            continue
        values = next(w[2] for w in want if w[0] == label)
        if values[-1] is None:  # the table leaves out a balance the data never states
            check(tile["value"] == UNSTATED and label not in closing, "last", f"{label} has no stated balance")
            continue
        closed[label] = True
        check(label in closing and reading(kind, closing[label]) == reading(kind, tile["value"]), "last",
              f"{label}: tile {tile['value']}, closing row {closing.get(label)}")
    check(set(closing) == set(closed), "last", f"closing row has {sorted(closing)}")
    return seen


def main():
    mapping = build_cases.load_mapping()
    files = [("purchase", DATA)] + [(n, FOLDER / f"{n}.json") for n in build_cases.LINES.values() if n != "purchase"]
    examples = {}  # page name -> {example number: source case}
    for name, path in files:
        found = {}
        for case in json.loads(path.read_text(encoding="utf-8-sig"), parse_float=Decimal, parse_int=Decimal):
            for cid in dict.fromkeys(mapping[i] for i in case["src_ids"] if mapping[i]):
                found.setdefault(cid, []).append(case)
        examples[name] = found
    # an example can belong to a case of another page: it is shown there
    by_line = {}
    for found in examples.values():
        for cid, group in found.items():
            by_line.setdefault(build_cases.LINES[cid.rsplit("-", 1)[0]], {}).setdefault(cid, []).extend(group)
    bad, total_examples, total_tiles = [], 0, 0
    for name, _ in files:
        page = PAGES / f"cases-{name}.html"
        want = {}
        for cid, group in by_line[name].items():
            for k, case in enumerate(group, 1):
                want[f"{cid}-{k}" if len(group) > 1 else cid] = case
        want = {key: case for key, case in want.items() if key not in build_cases.DROPPED}
        run = subprocess.run(["node", str(HERE / "walk_steps.cjs"), str(page), str(SCRIPT)],
                             capture_output=True, encoding="utf-8")
        if run.returncode:
            bad.append(f"{page.name}: the player did not run: {run.stderr[-400:]}")
            continue
        shown = json.loads(run.stdout)
        facts = table_facts(page.read_text(encoding="utf-8"))
        if set(want) != set(shown):
            bad.append(f"{page.name}: examples on the page and in the data differ: {sorted(set(want) ^ set(shown))}")
        tiles = 0
        for key in sorted(set(want) & set(shown)):
            closing, posts, changes = facts[key]
            tiles += check_case(key, want[key], shown[key], closing, posts, changes, bad)
        total_examples += len(set(want) & set(shown))
        total_tiles += tiles
        print(f"{page.name}: examples={len(set(want) & set(shown))} tile readings={tiles}")
    # the pages must be exactly what the data gives now: finds hand edits and a forgotten rebuild,
    # also in the examples that use the owner's scene
    with tempfile.TemporaryDirectory() as fresh:
        subprocess.run([sys.executable, "-X", "utf8", "-B", str(HERE / "build_cases.py"), "--out", fresh],
                       check=True, capture_output=True)
        for new in sorted(Path(fresh).glob("*.html")):
            old = PAGES / new.name
            if not old.exists() or old.read_text(encoding="utf-8") != new.read_text(encoding="utf-8"):
                bad.append(f"{new.name}: differs from a fresh build, run build_cases.py")
    for line in bad[:20]:
        print("FAIL", line)
    print(f"pages={len(files)} examples={total_examples} tile readings={total_tiles} failures={len(bad)}")
    print("PASS" if not bad else "FAIL")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
