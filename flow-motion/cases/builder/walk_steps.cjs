// Runs the real assets/flow-steps.js on a built page with a minimal stand-in DOM and
// presses its buttons. Prints what every tile shows at every step, as JSON.
// Used by check_steps.py:  node walk_steps.cjs <page.html> <flow-steps.js>
const fs = require("fs");
const [page, script] = process.argv.slice(2);
const html = fs.readFileSync(page, "utf8");

const plain = (s) => String(s).replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&");

let frames = [], reduce = true, clock = 0;

class El {
  constructor(tag) {
    this.tag = tag; this.kids = []; this.attrs = {}; this.on = {}; this._html = ""; this.className = "";
    this.hidden = false; this.parent = null; this.classList = { toggle: () => {} };
  }
  set innerHTML(v) { this._html = String(v); this.kids = []; }
  get innerHTML() { return this._html; }
  set textContent(v) { this._html = String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;"); this.kids = []; }
  get textContent() { return plain(this._html); }
  setAttribute(k, v) { this.attrs[k] = v; }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; }
  appendChild(n) { n.parent = this; this.kids.push(n); return n; }
  insertBefore(n) { return this.appendChild(n); }
  addEventListener(type, fn) { this.on[type] = fn; }
  focus() {}
  closest() { return null; }
  press() { this.on.click({}); }
  key(key) { this.on.keydown({ key, preventDefault: () => {} }); }
  all(cls, out = []) {
    if (this.className.split(" ").includes(cls)) out.push(this);
    this.kids.forEach((k) => k.all(cls, out));
    return out;
  }
  one(cls) { const f = this.all(cls); if (f.length !== 1) throw new Error("expected one ." + cls + ", got " + f.length); return f[0]; }
}

const examples = [];
for (const [, id, body] of html.matchAll(/<article class="fc-case" id="([^"]+)"([\s\S]*?)<\/article>/g)) {
  const found = [...body.matchAll(/<div class="fc-ex"(?: id="([^"]+)")?(?: data-option="[^"]+")?>/g)];
  found.forEach((m) => {
    const ex = new El("div"), article = { id };
    ex.id = m[1] || "";
    ex.closest = () => article;
    ex.querySelector = () => new El("table");
    examples.push({ key: ex.id || id, ex });
  });
}
const block = html.match(/<script type="application\/json" id="fc-step-data">([\s\S]*?)<\/script>/);
if (!block) throw new Error("the page has no step data");

global.window = { matchMedia: () => ({ matches: reduce }) };
global.document = {
  getElementById: () => ({ textContent: block[1] }),
  querySelectorAll: () => examples.map((e) => e.ex),
  createElement: (tag) => new El(tag),
};
global.requestAnimationFrame = (fn) => frames.push(fn);
global.cancelAnimationFrame = () => {};
const flush = () => { while (frames.length) { clock += 250; frames.shift()(clock); } };

eval(fs.readFileSync(script, "utf8"));

const result = {};
for (const { key, ex } of examples) {
  const toggle = ex.kids[0];
  toggle.press();
  const root = ex.kids[1];
  const read = () => {
    flush();
    return {
      count: root.one("fc-count").textContent,
      quiet: root.one("fc-quiet").hidden ? "" : root.one("fc-quiet").textContent,
      post: root.one("fc-now-post").hidden ? "" : root.one("fc-now-post").kids[1].textContent,
      tiles: root.all("fc-tile").map((t) => ({
        label: t.one("fc-tile-label").textContent, value: t.one("fc-tile-value").textContent,
        caption: t.one("fc-tile-cap").textContent, state: t.attrs["data-state"],
      })),
    };
  };
  const next = root.one("fc-next-step"), back = root.one("fc-back"), restart = root.one("fc-restart");
  const last = root.one("fc-markers").kids.length - 1;
  reduce = true;
  const forward = [read()];
  for (let n = 1; n <= last; n++) { next.press(); forward.push(read()); }
  const backward = [read()];
  for (let n = last - 1; n >= 0; n--) { back.press(); backward.unshift(read()); }
  reduce = false;                       // with the counting animation
  const keys = [read()];
  for (let n = 1; n <= last; n++) { root.key("ArrowRight"); keys.push(read()); }
  restart.press();
  const again = read();
  reduce = true;
  result[key] = { forward, backward, keys, again };
}
process.stdout.write(JSON.stringify(result));
