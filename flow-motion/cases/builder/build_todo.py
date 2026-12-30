"""flow/todo.html: what still waits for a decision, for more work or for the user's reading.

todo.json holds the hand-written items. A number (td-01) is never reused, so an item can be named in a talk.
The options without an example, the normal values to confirm and the answers to read are collected from the other files."""
import html
import json
from pathlib import Path

from build_options import OPTIONS, USES, esc, need

DATA = json.loads((Path(__file__).resolve().parent / "todo.json").read_text(encoding="utf-8"))


def untried():
    """Options whose changed value no example shows: (option id, values)."""
    shown = {}
    for sets in USES.values():
        for op, value in sets.items():
            shown.setdefault(op, set()).update(value.split("|"))
    made = {op: [v["name"] for v in o["values"] if v["name"] != o["default"] and v["name"] not in shown.get(op, ())] for op, o in OPTIONS.items()}
    return {op: names for op, names in made.items() if names and op not in DATA["seen_everywhere"]}


def to_read(texts):
    """Case id -> the answers nobody has confirmed yet."""
    need(set(DATA["settled"]) <= {c for c, t in texts.items() if t["answers"]}, "todo.json: settled names a case without an answer")
    return {cid: [words for _, words in text["answers"]] for cid, text in texts.items() if text["answers"] and cid not in DATA["settled"]}


def count(texts):
    return len(DATA["decide"]) + 1, len(to_read(texts))


def page(head, examples, cards, names, texts):
    """examples: example id -> (case title, page name, case id); cards: case id -> card; names: line -> (system name, page name)."""
    ids = [item["id"] for item in DATA["decide"] + DATA["later"]] + ["td-05", "td-06", "td-07"]
    need(len(ids) == len(set(ids)), "todo.json: a number is used twice")

    def play(ex):
        need(ex in examples, f"todo.json: unknown example {ex}")
        return f'<a class="op-ex" href="cases-{examples[ex][1]}.html#{examples[ex][2]}"><b>▶ {ex}</b> {html.escape(examples[ex][0])}</a>'

    def item(number, title, body):
        return f'\n<article class="op" id="{number}"><h3><span class="fc-num">{number}</span> {title}</h3>{body}</article>'

    def written(it):
        choices = "".join(f"<li>{esc(c)}</li>" for c in it.get("choices", []))
        rows = [("ตอนนี้", esc(it["now"])), ("ทางเลือก", f"<ol>{choices}</ol>" if choices else ""), ("เหตุที่ค้าง", esc(it.get("why", ""))),
                ("กรณีที่เกี่ยวข้อง", "".join(play(x) for x in it["see"])),
                ("หน้าอื่น", " · ".join(f'<a href="{html.escape(href)}">{esc(text)}</a>' for href, text in it["links"]))]
        return item(it["id"], esc(it["title"]), "<dl>" + "".join(f"<dt>{name}</dt><dd>{text}</dd>" for name, text in rows if text) + "</dl>")

    waiting = [op for op, o in OPTIONS.items() if not o["sure"]]
    tries, read = untried(), to_read(texts)
    values = item("td-05", f"ค่าปกติของตัวเลือก {len(waiting)} ตัว ถูกต้องไหม",
                  '<dl><dt>ตอนนี้</dt><dd>ใส่ตามโปรแกรมที่อ้างอิงไว้ก่อน เช่น ลงบัญชีสินค้าแบบสิ้นงวด และสร้างรายการบัญชีแบบสั่งเป็นรอบ</dd>'
                  '<dt>หน้าอื่น</dt><dd><a href="options.html#asks">ดูค่าปกติทั้งหมดที่รอยืนยัน</a></dd></dl>')
    more = item("td-06", f"ตัวเลือก {len(tries)} ตัวยังไม่มีกรณีที่เปลี่ยนจากค่าปกติ",
                '<dl><dt>ตอนนี้</dt><dd>อธิบายไว้ในหน้าตัวเลือกแล้ว แต่ยังกดดูเป็นอนิเมชั่นไม่ได้</dd><dt>ตัวเลือก</dt><dd>'
                + "".join(f'<a href="options.html#{op}"><span class="fc-num">{op}</span> {esc(OPTIONS[op]["name"])} = {esc(" / ".join(v))}</a>' for op, v in tries.items()) + "</dd></dl>") if tries else ""
    systems = ""
    for name, file in names.values():
        mine = [cid for cid in read if names[cards[cid]["line"]][1] == file]
        if mine:
            rows = "".join(f'<tr><th scope="row"><a href="cases-{file}.html#{cid}"><b>{cid}</b> {html.escape(cards[cid]["title"])}</a></th>'
                           f'<td><ul>{"".join(f"<li>{esc(words)}</li>" for words in read[cid])}</ul></td></tr>' for cid in mine)
            systems += (f'<details><summary>{html.escape(name)} <span>{len(mine)} กรณี</span></summary><div class="bc-ref-table-wrap"><table class="op-clashes">'
                        f'<thead><tr><th scope="col">กรณี</th><th scope="col">ข้อสรุปที่ใส่ไว้ก่อน</th></tr></thead><tbody>{rows}</tbody></table></div></details>')
    reading = item("td-07", f"ข้อสรุป {len(read)} กรณีที่รอคุณอ่าน", '<dl><dt>ตอนนี้</dt><dd>ใส่คำตอบที่แนะนำไว้แล้ว ยังไม่มีใครยืนยัน '
                   f'เรื่องภาษีควรให้นักบัญชีดูด้วย</dd></dl>{systems}')
    parts = [("decide", "รอตัดสินใจ", "".join(written(x) for x in DATA["decide"]) + values, len(DATA["decide"]) + 1),
             ("more", "ยังทำไม่ครบ", more, len(tries)), ("read", "รออ่านตรวจ", reading, len(read)),
             ("later", "คุยตอนรวมงาน", "".join(written(x) for x in DATA["later"]), len(DATA["later"]))]
    parts = [part for part in parts if part[2]]
    menu = "".join(f'<a href="#{pid}">{title} <span>{n}</span></a>' for pid, title, _, n in parts)
    body = "".join(f'\n<section class="op-tab" id="{pid}"><h2>{title}</h2>{text}</section>' for pid, title, text, _ in parts)
    return f'''{head}
<body class="flow-page flow-doc flow-cases op-page todo-page" id="top">
  <nav class="docs-path" aria-label="ตำแหน่งในคู่มือ">
    <a href="../index.html">คู่มือทั้งหมด</a><span aria-hidden="true">/</span>
    <span>เรื่องที่ค้างไว้คุยต่อ</span>
  </nav>
  <header>
    <h1>เรื่องที่ค้างไว้คุยต่อ</h1>
    <p>แต่ละเรื่องบอกว่าตอนนี้ใช้แบบไหน และเลือกอะไรได้ อ้างด้วยรหัส td ได้เลย เช่น “td-01 เอาข้อ 1”</p>
  </header>
  <nav class="todo-menu" aria-label="กลุ่มเรื่องที่ค้าง">{menu}</nav>
  <main>{body}
  </main>
  <footer><a href="options.html">ตัวเลือกของระบบ</a><a href="#top">กลับขึ้นบน ↑</a></footer>
</body>
</html>
'''
