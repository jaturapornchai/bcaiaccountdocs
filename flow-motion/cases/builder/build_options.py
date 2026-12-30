"""The option wiki: flow/options.html, and the "options to set" line of every example.

options.json holds everything: `tabs` (the options by category), `uses` (example id -> option -> value;
"a|b" = the example compares both, "*" = related, any value), `clashes` and `fixed` rules.
Both directions of every link come from `uses`, so a case and an option can never disagree."""
import html
import json
import re
from pathlib import Path

DATA = json.loads((Path(__file__).resolve().parent / "options.json").read_text(encoding="utf-8"))
OPTIONS = {o["id"]: {**o, "tab": tab["no"]} for tab in DATA["tabs"] for o in tab["options"]}
ON, OFF = "เปิด", "ปิด"


def load_steps():
    """option_steps.tsv: example id -> step -> option -> value, only what that step shows."""
    made = {}
    for line in (Path(__file__).resolve().parent / "option_steps.tsv").read_text(encoding="utf-8").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        ex, steps, sets = line.split("\t")
        for step in steps.split(","):
            here = made.setdefault(ex, {}).setdefault(int(step), {})
            for item in sets.split(";"):
                op, _, value = item.strip().partition("=")
                here["op-" + op] = value
    return made


STEPS = load_steps()


def load_uses():
    """Example id -> option -> value; "a|b" = the example shows both, "*" = only related (`uses` in options.json)."""
    order = [o for t in DATA["tabs"] for o in (x["id"] for x in t["options"])]
    made = {ex: {op: "*" for op in ops} for ex, ops in DATA["uses"].items()}
    for ex, steps in STEPS.items():
        for step in sorted(steps):
            for op, value in steps[step].items():
                have = made.setdefault(ex, {}).get(op, "*")
                parts = [] if have == "*" else have.split("|")
                made[ex][op] = "|".join(parts + [v for v in value.split("|") if v not in parts])
    names = {o["id"]: [v["name"] for v in o["values"]] for t in DATA["tabs"] for o in t["options"]}
    for sets in made.values():
        for op, value in sets.items():
            if "|" in value and op in names:
                sets[op] = "|".join(sorted(value.split("|"), key=names[op].index))
    return {ex: dict(sorted(sets.items(), key=lambda item: order.index(item[0]) if item[0] in order else 0)) for ex, sets in made.items()}


USES = load_uses()
COMMON = DATA["documents"]["common"]
PAPERS = {d["id"]: {**d, "group": g["name"]} for g in DATA["documents"]["groups"] for d in g["items"]}
KINDS = {"ขัดกัน": "bad", "ช่องโหว่": "bad", "ต้องระวัง": "warn", "ไม่มีผล": "mute"}
PLAIN = re.compile(r"\bSML|trans_flag|\b[a-z]+_[a-z_]+\b")


class OptionError(ValueError):
    pass


def need(cond, msg):
    if not cond:
        raise OptionError(f"options.json: {msg}")


def esc(text):
    need(not PLAIN.search(text), f"internal name in reader text: {text!r}")
    return html.escape(text)


def names(op):
    return [v["name"] for v in OPTIONS[op]["values"]]


def check(examples):
    """Every link must point somewhere, and the normal values must not clash with each other."""
    need(len(OPTIONS) == sum(len(t["options"]) for t in DATA["tabs"]), "an option id is used twice")
    for op, o in OPTIONS.items():
        need(re.fullmatch(rf"op-{o['tab']}\d\d", op), f"{op}: the first digit is the category")
        need(o["default"] in names(op), f"{op}: unknown normal value")
        need(set(o["see"]) <= set(OPTIONS) - {op}, f"{op}: unknown related option")
        need(all(v["does"] for v in o["values"]), f"{op}: a value without an explanation")
    for ex, sets in USES.items():
        need(ex in examples, f"unknown example {ex}")
        need(sets, f"{ex}: no option")
        for op, value in sets.items():
            need(op in OPTIONS and (value == "*" or set(value.split("|")) <= set(names(op))), f"{ex}: bad setting {op}={value}")
    for c in DATA["clashes"]:
        need(c["kind"] in KINDS and len(c["when"]) == 2, f"bad clash {c['what']}")
        need(all(op in OPTIONS and v in names(op) for op, v in c["when"].items()), f"clash with an unknown value: {c['when']}")
        need(any(OPTIONS[op]["default"] != v for op, v in c["when"].items()), f"the normal values clash: {c['what']}")
        need(set(c["see"]) <= set(examples), f"clash example missing: {c['see']}")
    for row in DATA["pulls"]["rows"]:
        need(set(row["see"]) <= set(examples), f"example missing: {row['menu']}")
        need(all(not s["op"] or s["op"] in OPTIONS for s in row["sources"]), f"unknown option: {row['menu']}")
    for name, *_, ex in DATA["statuses"]["rows"]:
        need(ex in examples, f"example missing: {name}")
    for d, paper in PAPERS.items():
        need(paper["ops"] and set(paper["ops"]) <= set(OPTIONS) and len(set(paper["ops"])) == len(paper["ops"]), f"{d}: bad options")
    unused = set(OPTIONS) - {op for p in PAPERS.values() for op in p["ops"]} - set(COMMON)
    need(not unused, f"options that no document lists: {sorted(unused)}")
    for part in DATA["fixed"]:
        for _, see in part["rules"]:
            need(set(see) <= set(examples), f"rule example missing: {see}")


def paper_of(name):
    """The kind of document a step makes: its page in the wiki, or None (a cancellation is not a kind of its own)."""
    if re.match("^(บันทึก)?ยกเลิก", name):
        return None
    return next((d for d, paper in PAPERS.items() if re.search(paper["match"], name)), None)


def tag(flows):
    """Give every document of every example its kind. An option shown at a step must be listed by the menu of that step."""
    for ex, docs in flows.items():
        for doc in docs:
            kind = paper_of(doc["name"])
            if kind:
                doc["kind"] = kind
        for step, sets in STEPS.get(ex, {}).items():
            kind = next((doc.get("kind") for doc in docs if step in doc["steps"]), None)
            lost = [op for op in sets if kind and op not in PAPERS[kind]["ops"] + COMMON]
            need(not lost, f"documents: {ex} step {step} shows {lost}, but {kind} does not list it")
        asked = [doc["steps"][0] for doc in docs if doc.get("kind", "").endswith("-ok")]
        need(all(STEPS.get(ex, {}).get(step) for step in asked), f"option_steps.tsv: {ex} has an approval step without its option")
    return flows


def wiki(examples):
    """What the animation shows beside a document: its options, what each value does and an example of it."""
    shown = {}
    # a case that compares the two settings explains them best
    for ex, sets in sorted(USES.items(), key=lambda item: "เทียบ" not in examples[item[0]][0]):
        for op, value in sets.items():
            for v in value.split("|") if value != "*" else []:
                shown.setdefault(op, {}).setdefault(v, ex)
    return {"steps": STEPS, "options": {op: {"name": o["name"], "normal": o["default"], "care": o["care"], "values": [{"name": v["name"], "does": v["does"], **({"see": shown[op][v["name"]]} if v["name"] in shown.get(op, {}) else {})} for v in o["values"]]}
                        for op, o in OPTIONS.items()},
            "papers": {d: {"name": p["name"], "count": len(p["ops"])} for d, p in PAPERS.items()}}


def mark(value):
    return {ON: "☑", OFF: "☐"}.get(value, "◉")


def said(value):
    return "เทียบ " + " กับ ".join(value.split("|")) if "|" in value else value


def example_line(ex):
    """Under the story of an example: what has to be ticked, each one a link to its page in the wiki."""
    sets = USES.get(ex, {})

    def link(op, value):
        text = esc(OPTIONS[op]["name"])
        shown = f'<i aria-hidden="true">{mark(value)}</i> <b>{esc(said(value))}</b> ' if value != "*" else ""
        return f'<a class="fc-opt" href="options.html#{op}" data-ex="{ex}" data-value="{esc(value)}">{shown}{text}</a>'

    must = "".join(link(op, v) for op, v in sets.items() if v != "*")
    out = f'<span class="fc-opt-label">option ที่ใช้</span>{must}' if must else '<span class="fc-opt-label">ใช้ค่าปกติ ไม่ต้องตั้ง option</span>'
    return f'<div class="fc-options">{out}</div>'


def page(head, examples, flows):
    """examples: example id -> (case title, page name, case id); flows: example id -> its documents."""
    check(examples)
    called = {name: d for d, p in PAPERS.items() for name in [p["name"], *p["as"]]}
    case_of = {cid: page for _, page, cid in examples.values()}
    word = re.compile(r"\b[a-z]{2,3}-\d\d(?:-\d)?\b|" + "|".join(sorted((re.escape(html.escape(n)) for n in called), key=len, reverse=True)))

    def linked(text, me=""):
        """The first mention of every document becomes a link to its page, and a case number a link to the case."""
        seen = {me}

        def one(m):
            if m[0] in examples or m[0] in case_of:
                page, cid = (examples[m[0]][1:] if m[0] in examples else (case_of[m[0]], m[0]))
                return f'<a href="cases-{page}.html#{cid}">{m[0]}</a>'
            if m[0] not in called:
                return m[0]
            d = called[m[0]]
            if d in seen:
                return m[0]
            seen.add(d)
            return f'<a href="#{d}">{m[0]}</a>'
        return word.sub(one, esc(text))

    def paper(d):
        p = PAPERS[d]
        mine = {p["name"], *p["as"]}
        rows = DATA["pulls"]["rows"]
        source = list(dict.fromkeys(s["doc"] for r in rows if r["menu"] in mine for s in r["sources"]))
        target = list(dict.fromkeys(r["menu"] for r in rows if any(s["doc"] in mine for s in r["sources"])))
        cases = [ex for ex, docs in flows.items() if any(doc.get("kind") == d for doc in docs)]
        cases.sort(key=lambda ex: -len(set(USES.get(ex, {})) & set(p["ops"])))
        ops = "".join(f'<li><a href="#{op}">{esc(OPTIONS[op]["name"])}</a> <small>{" / ".join(esc(v["name"]) for v in OPTIONS[op]["values"])}</small></li>' for op in p["ops"])
        facts = [("ดึงเอกสารจาก", ", ".join(linked(x, d) for x in source)), ("ถูกดึงไปที่", ", ".join(linked(x, d) for x in target)),
                 ("เลือก option ได้", f"<ul>{ops}</ul>"), ("ใช้ร่วมทุกเมนู", " · ".join(f'<a href="#{op}">{esc(OPTIONS[op]["name"])}</a>' for op in COMMON)), ("ตัวอย่าง", "".join(play(ex) for ex in cases[:4]) + (f"<small>และอีก {len(cases) - 4} ตัวอย่าง</small>" if len(cases) > 4 else ""))]
        return f'\n<div class="op op-paper" id="{d}"><h3>เมนู{esc(p["name"])} <small>{len(p["ops"])} option</small> <a href="#papers">‹ ทุกเมนู</a></h3><dl>' + "".join(f"<dt>{name}</dt><dd>{text}</dd>" for name, text in facts if text) + "</dl></div>"
    topics = list(dict.fromkeys(t for want in ("ต้นทุน", "อนุมัติ", "ซื้อ", "ขาย") for t in [want])) + sorted(
        {t for o in OPTIONS.values() for t in o["topics"]} - {"ต้นทุน", "อนุมัติ", "ซื้อ", "ขาย"})

    def play(ex):
        return f'<a class="op-ex" href="cases-{examples[ex][1]}.html#{examples[ex][2]}" data-ex="{ex}"><b>▶ {ex}</b> {html.escape(examples[ex][0])}</a>'

    def to(op):
        return f'<a href="#{op}"><span class="fc-num">{op}</span> {esc(OPTIONS[op]["name"])}</a>'

    def entry(o):
        op = o["id"]
        users = [(ex, sets[op]) for ex, sets in USES.items() if op in sets]
        rows = ""
        for v in o["values"]:
            shown = "".join(play(ex) for ex, value in users if v["name"] in value.split("|"))
            normal = ' <small>ค่าปกติ</small>' if v["name"] == o["default"] else ""
            rows += (f'<li data-value="{esc(v["name"])}"><label><input type="radio" name="{op}" value="{esc(v["name"])}"'
                     f'{" checked" if normal else ""}> <b>{esc(v["name"])}</b>{normal}</label>'
                     f'<div><p>{linked(v["does"])}</p>{shown}</div></li>')
        near = "".join(play(ex) for ex, value in users if value == "*")
        clash = "".join(f'<li><a href="#clash-{n}">{esc(c["kind"])}</a> เมื่อ {pair(c)}</li>'
                        for n, c in enumerate(DATA["clashes"], 1) if op in c["when"])
        guides = " · ".join(f'<a href="{html.escape(href)}">{esc(text)}</a>' for href, text in o["guide"])
        papers = "ทุกเมนู" if op in COMMON else ", ".join(f'<a href="#{d}">{esc(p["name"])}</a>' for d, p in PAPERS.items() if op in p["ops"])
        facts = [("ใช้กับเมนู", papers), ("ระวัง", "<br>".join(linked(t) for t in o["care"])), ("ตัวอย่างที่เกี่ยวข้อง", near),
                 ("ตัวเลือกที่เกี่ยวข้อง", "".join(to(x) for x in o["see"])), ("ขัดกับ", f"<ul>{clash}</ul>" if clash else ""),
                 ("คู่มือ", guides)]
        more = "".join(f"<dt>{name}</dt><dd>{text}</dd>" for name, text in facts if text)
        ask = f'<p class="op-ask"><b>ต้องตัดสินใจ</b> {esc(o["ask"])}</p>' if o["ask"] else ""
        unsure = "" if o["sure"] else '<span class="op-unsure">รอยืนยันค่าปกติ</span>'
        chips = "".join(f'<button type="button" data-topic="{esc(t)}">{esc(t)}</button>' for t in o["topics"])
        return (f'\n<article class="op" id="{op}" data-topics="{esc(" ".join(o["topics"]))}" data-ask="{int(bool(o["ask"]))}" data-unsure="{int(not o["sure"])}">'
                f'<h4><span class="fc-num">{op}</span> {esc(o["name"])}</h4><p class="op-tags">{chips}{unsure}</p>'
                f'<ul class="op-values">{rows}</ul>{ask}<div class="op-now" hidden></div>{f"<dl>{more}</dl>" if more else ""}</article>')

    def pair(c):
        return " + ".join(f'<a href="#{op}">{esc(OPTIONS[op]["name"])}</a> = {esc(v)}' for op, v in c["when"].items())

    def source(s):
        limit = f' <a href="#{s["op"]}">{s["op"]}</a>' if s["op"] else ""
        return f'<li>{linked(s["doc"])}{" <em>ข้ามขั้น</em>" if s["skip"] else ""}{limit}</li>'

    pulls, last = "", ""
    for row in DATA["pulls"]["rows"]:
        if row["group"] != last:
            last = row["group"]
            pulls += f'<tr class="op-pull-group"><th colspan="3" scope="colgroup">{esc(last)}</th></tr>'
        pulls += (f'<tr><th scope="row">{linked(row["menu"])}</th><td><ul>{"".join(source(s) for s in row["sources"])}</ul></td>'
                  f'<td>{"".join(play(x) for x in row["see"])}</td></tr>')
    states = "".join(f'<tr><th scope="row"><em class="doc-status" data-status="{esc(name)}">{esc(name)}</em></th><td>{esc(means)}</td><td>{esc(pull)}</td><td>{esc(undo)}</td><td>{play(ex)}</td></tr>'
                     for name, means, pull, undo, ex in DATA["statuses"]["rows"])
    notes = "".join(f"<li>{esc(note)}</li>" for note in DATA["statuses"]["notes"])
    pull_rules = "".join(f"<li>{esc(rule)}</li>" for rule in DATA["pulls"]["rules"])
    body, index = "", ""
    for tab in DATA["tabs"]:
        groups = list(dict.fromkeys(o["group"] for o in tab["options"]))
        body += f'\n<section class="op-tab" id="tab-{tab["no"]}"><h2>{tab["no"]}. {esc(tab["name"])}</h2><p class="hint">{esc(tab["note"])}</p>'
        links = ""
        for g in groups:
            mine = [o for o in tab["options"] if o["group"] == g]
            body += f'\n<div class="op-group"><h3>{esc(g)}</h3>{"".join(entry(OPTIONS[o["id"]]) for o in mine)}</div>'
            links += f'<li class="op-in-group"><b>{esc(g)}</b><ul>' + "".join(
                f'<li data-op="{o["id"]}"><a href="#{o["id"]}">{esc(o["name"])}</a> <em></em></li>' for o in mine) + "</ul></li>"
        body += "</section>"
        index += f'<details open><summary>{tab["no"]}. {esc(tab["name"])} <span>{len(tab["options"])}</span></summary><ul>{links}</ul></details>'
    groups = list(dict.fromkeys(p["group"] for p in PAPERS.values()))
    papers = "".join(f'<div class="op-menu"><b>{esc(g)}</b>' + "".join(f'<a href="#{d}">{esc(p["name"])} <span>{len(p["ops"])}</span></a>' for d, p in PAPERS.items() if p["group"] == g) + "</div>" for g in groups)
    papers = f'<div class="op-menus">{papers}</div>' + "".join(paper(d) for d in PAPERS)
    pick = '<option value="">ทุกเมนู</option>' + "".join(f'<optgroup label="{esc(g)}">' + "".join(f'<option value="{d}">{esc(p["name"])}</option>' for d, p in PAPERS.items() if p["group"] == g) + "</optgroup>" for g in groups)
    clashes = "".join(
        f'<tr id="clash-{n}" data-kind="{KINDS[c["kind"]]}"><th scope="row"><span class="op-kind">{esc(c["kind"])}</span></th><td>{pair(c)}</td>'
        f'<td>{esc(c["what"])}</td><td>{esc(c["fix"])}<br>{"".join(play(x) for x in c["see"])}</td></tr>' for n, c in enumerate(DATA["clashes"], 1))
    fixed = "".join(f'<h3>{esc(part["topic"])}</h3><ul>' + "".join(
        f'<li>{esc(rule)} {"".join(play(x) for x in see)}</li>' for rule, see in part["rules"]) + "</ul>" for part in DATA["fixed"])
    asks = "".join(f'<li>{to(op)}<br>{esc(o["ask"])}</li>' for op, o in OPTIONS.items() if o["ask"])
    asks = f'<ul class="op-asks">{asks}</ul>' if asks else ""
    waiting = {op: o for op, o in OPTIONS.items() if not o["sure"]}
    unsure = "".join(f'<tr><td>{to(op)}</td><td><b>{esc(o["default"])}</b></td><td>{esc(next(v["does"] for v in o["values"] if v["name"] == o["default"]))}</td></tr>'
                     for op, o in waiting.items())
    data = {"menus": {d: p["ops"] for d, p in PAPERS.items()}, "uses": USES, "titles": {ex: examples[ex][0] for ex in USES}, "clashes": [{"when": c["when"], "kind": c["kind"], "what": c["what"], "fix": c["fix"]} for c in DATA["clashes"]]}
    chips = "".join(f'<button type="button" id="topic-{n}" data-topic="{esc(t)}" aria-pressed="false">{esc(t)} <span>{sum(t in o["topics"] for o in OPTIONS.values())}</span></button>' for n, t in enumerate(topics, 1))
    return f'''{head}
<body class="flow-page flow-doc flow-cases op-page" id="top">
  <nav class="docs-path" aria-label="ตำแหน่งในคู่มือ">
    <a href="../index.html">คู่มือทั้งหมด</a><span aria-hidden="true">/</span>
    <span>ตัวเลือกของระบบ</span>
  </nav>
  <header>
    <h1>ตัวเลือกของระบบ ({len(OPTIONS)} ตัว)</h1>
    <p>แต่ละตัวเลือกบอกว่าตั้งแล้วเกิดอะไร กดรหัสเพื่อดูตัวอย่าง หรือลองเปลี่ยนค่าเพื่อดูว่าขัดกับตัวเลือกอื่นไหม</p>
  </header>
  <div class="op-bar">
    <div class="fc-filter" role="group" aria-label="กรองตามเรื่อง"><button type="button" data-topic="" aria-pressed="true">ทั้งหมด</button>{chips}</div>
    <div class="op-row"><label class="op-pick">เมนู <select id="op-pick">{pick}</select></label><p id="op-status" role="status"></p></div>
  </div>
  <section class="op-need" id="op-need" hidden></section>
  <div class="op-layout">
    <nav class="op-index" aria-label="ตัวเลือกแยกตามหมวด"><p class="op-to-menus"><a href="#papers">เลือกตามเมนู ({len(PAPERS)})</a></p>{index}
      <p><a href="#pulls">เมนูไหนดึงเอกสารอะไรได้</a><a href="#status">สถานะเอกสาร</a><a href="#clashes">ตัวเลือกที่ขัดกัน ({len(DATA["clashes"])})</a><a href="#fixed">กฎตายตัว</a><a href="#asks">ค่าปกติที่รอยืนยัน ({len(waiting)})</a></p>
    </nav>
    <main><section class="op-tab" id="papers"><h2>เลือกตามเมนู</h2><p class="hint">กดเมนู แล้วจะเหลือเฉพาะ option ที่เมนูนั้นเลือกได้</p>{papers}</section>
{body}
<section class="op-tab" id="pulls"><h2>เมนูไหนดึงเอกสารอะไรได้</h2>
<ul>{pull_rules}</ul>
<div class="bc-ref-table-wrap"><table class="op-clashes op-pulls"><thead><tr><th scope="col">เมนูปลายทาง</th><th scope="col">ดึงเอกสารต้นทางได้จาก</th><th scope="col">ตัวอย่าง</th></tr></thead><tbody>{pulls}</tbody></table></div>
<p class="hint">รหัส op ข้างเอกสารคือตัวเลือกที่กรองหรือจำกัดการดึงเอกสารนั้น</p></section>
<section class="op-tab" id="status"><h2>สถานะเอกสาร</h2>
<p class="hint">ทุกอนิเมชั่นที่มีการดึงหรือยกเลิกเอกสาร บอกสถานะของแต่ละใบทีละขั้น</p>
<div class="bc-ref-table-wrap"><table class="op-clashes"><thead><tr><th scope="col">สถานะ</th><th scope="col">หมายถึง</th><th scope="col">ดึงไปใช้ต่อ</th><th scope="col">ยกเลิก</th><th scope="col">ตัวอย่าง</th></tr></thead><tbody>{states}</tbody></table></div>
<ul>{notes}</ul></section>
<section class="op-tab" id="clashes"><h2>ตัวเลือกที่ขัดกัน</h2>
<p class="hint">ค่าปกติทั้งชุดไม่ขัดกัน แถวที่ตรงกับค่าที่เลือกอยู่จะมีสี</p>
<div class="bc-ref-table-wrap"><table class="op-clashes"><thead><tr><th scope="col">ระดับ</th><th scope="col">เมื่อตั้งแบบนี้</th><th scope="col">เกิดอะไร</th><th scope="col">ควรทำอย่างไร</th></tr></thead><tbody>{clashes}</tbody></table></div></section>
<section class="op-tab" id="fixed"><h2>กฎตายตัว</h2><p class="hint">เรื่องเหล่านี้ไม่มีตัวเลือกให้ตั้ง ระบบทำแบบเดียวเสมอ</p>{fixed}</section>
<section class="op-tab" id="asks"><h2>ค่าปกติที่รอยืนยัน</h2>{asks}<p class="hint">ค่าปกติของ {len(waiting)} ตัวนี้ใส่ตามโปรแกรมที่อ้างอิงไว้ก่อน</p>
<div class="bc-ref-table-wrap"><table class="op-clashes"><thead><tr><th scope="col">ตัวเลือก</th><th scope="col">ค่าปกติ</th><th scope="col">ผล</th></tr></thead><tbody>{unsure}</tbody></table></div></section>
    </main>
  </div>
  <footer><a href="usecases.html">กรณีใช้งานแยกตามระบบ</a><a href="#top">กลับขึ้นบน ↑</a></footer>
  <script type="application/json" id="op-data">{json.dumps(data, ensure_ascii=False, separators=(",", ":"))}</script>
  <script src="../assets/options.js"></script>
</body>
</html>
'''
