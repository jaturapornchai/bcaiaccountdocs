"""อ่านสเปกเฉพาะหัวข้อเป็นข้อความล้วน เพื่อให้ AI ใช้ context น้อย

  python -B -X utf8 read_docs.py                      สารบัญตามงาน
  python -B -X utf8 read_docs.py flow/po.html         หัวข้อในหน้านั้น พร้อมจำนวนตัวอักษร
  python -B -X utf8 read_docs.py flow/po.html#receive เนื้อหาหัวข้อนั้น และหัวข้อที่เกี่ยวข้อง
  python -B -X utf8 read_docs.py --find คำค้น         หัวข้อที่มีคำนั้น
"""

from html.parser import HTMLParser
from pathlib import Path
import re
import sys


ROOT = Path(__file__).resolve().parent
FOLDERS = ("overview", "flow", "inventory", "costing", "accounting")
VOID = {"area", "br", "col", "hr", "img", "input", "link", "meta", "source", "wbr"}
SKIP = {"script", "style", "svg", "nav", "button", "head"}
HEAD = re.compile(r"h[1-6]")
AI_GUIDE = re.compile(r'<a class="ai-guide" href="[^"]+">[^<]+</a>')
BLOCK = {"article", "section", "div", "details", "summary", "table", "thead", "tbody", "tfoot", "tr", "ul", "ol", "li",
         "p", "pre", "main", "header", "footer", "figure", "figcaption", "blockquote", "dl", "dt", "dd", "body",
         "h1", "h2", "h3", "h4", "h5", "h6"}
# ยาวกว่านี้ให้เลือกหัวข้อย่อยก่อน ไม่ตัดเนื้อหาทิ้งเงียบ ๆ
LIMIT = 24000


class Node:
    __slots__ = ("tag", "id", "href", "up", "kids")

    def __init__(self, tag, attrs=(), up=None):
        attrs = dict(attrs)
        self.tag, self.id, self.href, self.up, self.kids = tag, attrs.get("id"), attrs.get("href"), up, []

    def walk(self):
        stack = [self]
        while stack:
            node = stack.pop()
            yield node
            stack.extend(k for k in reversed(node.kids) if isinstance(k, Node))


class Tree(HTMLParser):
    def __init__(self, text):
        super().__init__(convert_charrefs=True)
        self.root = self.at = Node("root")
        self.feed(text)
        self.close()

    def handle_starttag(self, tag, attrs):
        # แท็กที่ HTML ยอมให้ไม่ต้องปิด
        if tag in ("li", "tr", "td", "th", "p") and self.at.tag == tag:
            self.at = self.at.up
        node = Node(tag, attrs, self.at)
        self.at.kids.append(node)
        if tag not in VOID:
            self.at = node

    def handle_startendtag(self, tag, attrs):
        self.at.kids.append(Node(tag, attrs, self.at))

    def handle_endtag(self, tag):
        node = self.at
        while node.up and node.tag != tag:
            node = node.up
        if node.up:
            self.at = node.up

    def handle_data(self, data):
        self.at.kids.append(data)


def pages():
    return ["index.html"] + sorted(p.relative_to(ROOT).as_posix() for d in FOLDERS for p in (ROOT / d).glob("*.html"))


def load(page):
    return Tree((ROOT / page).read_text(encoding="utf-8")).root


def flat(part):
    if isinstance(part, str):
        return part
    if part.tag in SKIP:
        return ""
    if part.tag == "br":
        return " / "
    inner = "".join(map(flat, part.kids))
    return f" {inner} " if part.tag in BLOCK else inner


def tidy(text):
    return re.sub(r"\s+", " ", text).strip()


def render(parts, link=None):
    """แปลงเป็นข้อความบรรทัดละเรื่อง link คือวิธีเขียนลิงก์ ถ้าไม่ส่งมาจะเหลือเฉพาะข้อความ"""
    lines, run = [], []

    def flush(prefix=""):
        text = tidy("".join(run))
        run.clear()
        if text:
            lines.append(prefix + text)

    def visit(part, prefix=""):
        if isinstance(part, str):
            run.append(part)
        elif part.tag in SKIP:
            return
        elif part.tag == "br":
            run.append(" / ")
        elif part.tag == "tr":
            flush()
            lines.append(" | ".join(tidy(flat(c)) for c in part.kids if isinstance(c, Node)))
        elif part.tag == "a" and link and part.href:
            run.append(link(tidy(flat(part)), part.href))
        elif part.tag in BLOCK:
            flush()
            mark = "#" * int(part.tag[1]) + " " if HEAD.fullmatch(part.tag) else "- " if part.tag == "li" else ""
            for kid in part.kids:
                if isinstance(kid, Node) and kid.tag in BLOCK:
                    flush(mark)
                visit(kid)
            flush(mark)
        else:
            for kid in part.kids:
                visit(kid)

    for part in parts:
        visit(part)
    flush()
    return "\n".join(lines)


def section(node):
    """เนื้อหาของ id: กรอบเอาทั้งกรอบ หัวเรื่องเอาถึงก่อนหัวเรื่องระดับเดียวกัน"""
    while node.tag not in BLOCK and node.up.up:
        node = node.up
    if not HEAD.fullmatch(node.tag):
        return [node]
    siblings = node.up.kids
    start = end = siblings.index(node)
    if node.up.tag in ("summary", "header"):
        return [node.up.up]
    for end in range(start + 1, len(siblings)):
        kid = siblings[end]
        if isinstance(kid, Node) and any(HEAD.fullmatch(n.tag) and n.tag <= node.tag for n in kid.walk()):
            return siblings[start:end]
    return siblings[start:]


def title(parts):
    for part in parts:
        for node in part.walk() if isinstance(part, Node) else ():
            if HEAD.fullmatch(node.tag) or node.tag == "summary":
                return tidy(flat(node))[:90]
    return tidy(" ".join(map(flat, parts)))[:60]


def resolve(page, href):
    """ที่อยู่ลิงก์เทียบจากโฟลเดอร์สเปก หรือ None ถ้าไม่ใช่หน้าสเปก"""
    path, _, frag = href.partition("#")
    if ":" in path:
        return None
    file = ((ROOT / page).parent / path).resolve() if path else ROOT / page
    if file.suffix != ".html" or not file.is_relative_to(ROOT):
        return None
    return file.relative_to(ROOT).as_posix() + (f"#{frag}" if frag else "")


def outline(root):
    """หัวข้อที่เปิดตรงได้ของหน้า: (id, ชื่อ, เนื้อหา)"""
    seen = set()
    for node in root.walk():
        if not node.id or node.tag not in ("section", "article", "details") and not HEAD.fullmatch(node.tag):
            continue
        parts = section(node)
        key = title(parts)
        if key and key not in seen:
            seen.add(key)
            yield node.id, key, parts


def reader_notice():
    """ใช้ข้อความต้นฉบับแม้อ่านตรงเข้าหัวข้อหรือค้นคำ"""
    page = "overview/rules.html"
    note = next(n for n in load(page).walk() if n.id == "ai-reader")
    return f"{render([note])} [{page}#ai-unclear]"


def contents():
    topics = next(n for n in load("index.html").walk() if n.id == "topics")
    print("เปิดหัวข้อด้วย python -B -X utf8 read_docs.py ที่อยู่ในวงเล็บเหลี่ยม เช่น flow/po.html#receive")
    print("[#ชื่อ] ที่ไม่มีชื่อหน้า อยู่หน้าเดียวกับลิงก์ก่อนหน้าในเรื่องเดียวกัน")
    for topic in topics.kids:
        if not isinstance(topic, Node) or topic.tag != "div":
            continue
        last = None

        def link(text, href):
            nonlocal last
            target = resolve("index.html", href)
            page, _, name = target.partition("#")
            short = f"#{name}" if name and page == last else target
            last = page
            return f"{text} [{short}]"
        print(render([topic], link))


def backlinks(target):
    """หัวข้อในหน้าอื่นที่อ้างถึงหัวข้อนี้"""
    name = target.partition("#")[2]
    found = []
    for page in pages()[1:]:
        text = (ROOT / page).read_text(encoding="utf-8")
        if name == "ai-unclear":
            text = AI_GUIDE.sub("", text)
        if f'#{name}"' not in text:
            continue
        for node in Tree(text).root.walk():
            if node.tag == "a" and node.href and node.href.endswith("#" + name) and resolve(page, node.href) == target:
                up = node.up
                while up and not up.id:
                    up = up.up
                found.append(f"{page}#{up.id}" if up else page)
    return found


def show(target, whole=False):
    page, _, name = target.partition("#")
    if page not in pages():
        sys.exit(f"ไม่มีหน้า {page} ดูชื่อหน้าจากสารบัญ")
    root = load(page)
    if not name:
        print(f"{page} เปิดหัวข้อด้วย {page}#ชื่อหัวข้อ (ตัวเลขคือจำนวนตัวอักษร)")
        for key, text, parts in outline(root):
            print(f"#{key} {text} ({len(render(parts)):,})")
        return
    node = next((n for n in root.walk() if n.id == name), None)
    if node is None:
        sys.exit(f"ไม่มีหัวข้อ #{name} ใน {page} ดูรายชื่อด้วย read_docs.py {page}")
    parts = section(node)
    text = render(parts)
    if len(text) > LIMIT and not whole:
        print(f"{target} ยาว {len(text):,} ตัวอักษร เลือกหัวข้อย่อย หรือใส่ --all เพื่ออ่านทั้งหมด")
        box = Node("root")
        box.kids = parts
        for key, label, inner in outline(box):
            if key != name:
                print(f"#{key} {label} ({len(render(inner)):,})")
        return
    print(f"[{target}]\n{text}")
    inside = {f"{page}#{n.id}" for p in parts if isinstance(p, Node) for n in p.walk() if n.id}
    out = [resolve(page, n.href) for p in parts if isinstance(p, Node) for n in p.walk() if n.tag == "a" and n.href]
    out = [t for t in dict.fromkeys(out) if t and t not in inside]
    back = [t for t in dict.fromkeys(backlinks(target)) if t not in inside and t not in out]
    if out:
        print("\nอ่านต่อ: " + " · ".join(out))
    if back:
        print("ถูกอ้างจาก: " + " · ".join(back))


def find(word):
    word = tidy(word).lower()
    found = False
    for page in pages():
        # ไม่นับลิงก์กฎสำหรับ AI ที่มีทุกหน้าเป็นผลค้นหา
        text = AI_GUIDE.sub("", (ROOT / page).read_text(encoding="utf-8"))
        if word not in text.lower():
            continue
        found = True
        hits = [(key, label, tidy(render(parts)).lower().count(word)) for key, label, parts in outline(Tree(text).root)]
        hits = [h for h in hits if h[2]]
        print(f"{page} " + (" · ".join(f"#{k} {t} ({c})" for k, t, c in hits[:12]) or "พบนอกหัวข้อ"))
        if len(hits) > 12:
            print(f"  อีก {len(hits) - 12} หัวข้อในหน้านี้ ใช้คำที่เจาะจงขึ้น")
    if not found:
        print("ไม่พบคำนี้ในสเปก หากยังขาดข้อมูล ให้ระบุงานที่ค้นและคำถามใน Prompt ถึงลุงจืด")


if __name__ == "__main__":
    args = sys.argv[1:]
    if not args or args[0].replace("\\", "/") not in ("overview/rules.html#ai-unclear", "overview/rules.html#ai-reader"):
        print(reader_notice())
    if not args:
        contents()
    elif args[0] == "--find" and len(args) > 1:
        find(" ".join(args[1:]))
    else:
        show(args[0].replace("\\", "/"), "--all" in args[1:])
