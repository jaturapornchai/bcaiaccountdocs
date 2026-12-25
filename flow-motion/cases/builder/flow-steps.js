/* Step by step view of a use case (flow/cases-*.html).
   Every value comes from the JSON block #fc-step-data written by the page generator.
   Without this script the table stays as it is. */
(function () {
  "use strict";
  var source = document.getElementById("fc-step-data");
  if (!source) return;
  var DATA = JSON.parse(source.textContent);
  var COUNT_MS = 600, PLAY_MS = 3000;

  function still() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function el(tag, cls, parent, markup) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (markup) node.innerHTML = markup;
    if (parent) parent.appendChild(node);
    return node;
  }

  function button(cls, parent, text) {
    var node = el("button", cls, parent, text);
    node.type = "button";
    return node;
  }

  /* aria-disabled keeps the focus on the button, so the arrow keys keep working */
  function enable(node, on) {
    node.setAttribute("aria-disabled", String(!on));
  }

  function text(markup) {
    var node = el("span", "", null, markup);
    return node.textContent;
  }

  function places(number) {
    var dot = number.indexOf(".");
    return dot < 0 ? 0 : number.length - dot - 1;
  }

  /* Counts from one figure to the next; what stays on screen is always the built text. */
  function show(tile, value, animate) {
    cancelAnimationFrame(tile.frame);
    var from = tile.number, to = value.n === null ? null : Number(value.n);
    tile.number = to;
    if (!animate || from === null || to === null || from === to || still()) {
      tile.value.innerHTML = value.v;
      return;
    }
    var digits = Math.max(places(value.n), /\.\d/.test(value.v) ? 2 : 0), start = null;
    var format = { minimumFractionDigits: digits, maximumFractionDigits: digits };
    function tick(now) {
      if (start === null) start = now;
      var t = Math.min(1, (now - start) / COUNT_MS);
      if (t === 1) {
        tile.value.innerHTML = value.v;
        return;
      }
      var current = from + (to - from) * (1 - Math.pow(1 - t, 3));
      tile.number = current;
      tile.value.textContent = current.toLocaleString("en-US", format);
      tile.frame = requestAnimationFrame(tick);
    }
    tile.value.textContent = from.toLocaleString("en-US", format);
    tile.frame = requestAnimationFrame(tick);
  }

  function player(data, label) {
    var last = data.steps.length - 1, position = 0, timer = null;
    var root = el("div", "fc-player");
    root.setAttribute("role", "group");
    root.setAttribute("aria-label", "ดูทีละขั้น " + label);
    root.tabIndex = -1;

    var bar = el("div", "fc-controls", root);
    var back = button("fc-back", bar, "‹ ย้อนกลับ");
    var next = button("fc-next-step", bar, "ถัดไป ›");
    var restart = button("fc-restart", bar, "เริ่มใหม่");
    var play = button("fc-play", bar, "เล่นต่อเนื่อง");

    var markers = el("ol", "fc-markers", root);
    var marks = data.steps.map(function (step, n) {
      var mark = button("", el("li", "", markers), n ? String(n) : "เริ่ม");
      mark.setAttribute("aria-label", n ? "ขั้นที่ " + n + " " + step.plain : "ยอดตั้งต้น");
      mark.addEventListener("click", function () { stop(); go(n); });
      return mark;
    });

    var head = el("div", "fc-now", root);
    var count = el("p", "fc-count", head);
    var name = el("p", "fc-now-name", head);
    var detail = el("p", "fc-now-detail", head);

    var box = el("ul", "fc-tiles", root);
    var tiles = data.tiles.map(function (info) {
      var item = el("li", "fc-tile", box);
      el("span", "fc-tile-label", item, info.label + (info.unit ? " <small>(" + info.unit + ")</small>" : ""));
      var tile = { item: item, number: null, frame: 0 };
      tile.value = el("b", "fc-tile-value", item);
      tile.caption = el("span", "fc-tile-cap", item);
      if (info.note) el("small", "fc-tile-note", item, info.note);
      return tile;
    });
    var quiet = el("p", "fc-quiet", root);
    var account = el("div", "fc-now-post", root);
    el("p", "fc-post-title", account, "ลงบัญชีของขั้นนี้");
    var post = el("div", "", account);
    var live = el("p", "fc-sr", root);
    live.setAttribute("aria-live", "polite");

    function announce(step) {
      var said = [(position ? "ขั้นที่ " + position + " จาก " + last + " " : "") + step.plain];
      var changed = 0;
      step.t.forEach(function (value, i) {
        if (value.s === "same" || value.s === "na") return;
        changed++;
        said.push(text(data.tiles[i].label) + " " + text(value.v) + " " + text(value.c));
      });
      if (position && !changed) said.push(quiet.textContent);
      live.textContent = said.join(" · ");
    }

    function go(target, silent) {
      var moved = target !== position;
      position = Math.max(0, Math.min(last, target));
      var step = data.steps[position];
      count.textContent = position ? "ขั้นที่ " + position + " จาก " + last : "ก่อนเริ่ม · มี " + last + " ขั้น";
      if (step.meta) count.innerHTML = count.textContent + " <span>" + step.meta + "</span>";
      name.innerHTML = (step.badge ? '<span class="fc-badge fc-badge-' + step.state + '">' + step.badge + "</span> " : "")
        + "<strong>" + step.name + "</strong>";
      detail.innerHTML = step.detail;
      detail.hidden = !step.detail;
      step.t.forEach(function (value, i) {
        var tile = tiles[i];
        tile.item.setAttribute("data-state", value.s);
        show(tile, value, moved);
        tile.caption.innerHTML = value.s === "same" && position && value.c !== "ไม่เปลี่ยน"
          ? "ไม่เปลี่ยน · " + value.c : value.c;
      });
      var unstated = step.t.filter(function (value) { return value.s === "na"; }).length;
      var nothing = position > 0 && step.t.every(function (value) { return value.s === "same" || value.s === "na"; });
      quiet.hidden = !(nothing || !tiles.length);
      quiet.textContent = !tiles.length ? "กรณีนี้ไม่มียอดสต็อกหรือยอดเงินที่ต้องติดตาม"
        : !unstated ? "ขั้นนี้ยอดไม่เปลี่ยน"
        : unstated < tiles.length ? "ยอดที่ข้อมูลระบุไม่เปลี่ยน ส่วนที่เหลือยังไม่ระบุ"
        : "ขั้นนี้ข้อมูลไม่ได้บอกยอด";
      post.innerHTML = step.post;
      account.hidden = !step.post;
      marks.forEach(function (mark, n) {
        if (n === position) mark.setAttribute("aria-current", "step");
        else mark.removeAttribute("aria-current");
      });
      enable(back, position > 0);
      enable(restart, position > 0);
      enable(next, position < last);
      if (!silent) announce(step);
    }

    function stop() {
      clearInterval(timer);
      timer = null;
      play.textContent = "เล่นต่อเนื่อง";
      play.setAttribute("aria-pressed", "false");
    }

    back.addEventListener("click", function () { stop(); go(position - 1); });
    next.addEventListener("click", function () { stop(); go(position + 1); });
    restart.addEventListener("click", function () { stop(); go(0); });
    play.addEventListener("click", function () {
      if (timer) return stop();
      go(position === last ? 0 : position + 1);
      if (position === last) return;
      play.textContent = "หยุด";
      play.setAttribute("aria-pressed", "true");
      timer = setInterval(function () {
        go(position + 1);
        /* a filtered-out case, or the last step, ends the play-through */
        if (position === last || root.closest("[hidden]")) stop();
      }, PLAY_MS);
    });
    root.addEventListener("keydown", function (e) {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      stop();
      go(position + (e.key === "ArrowRight" ? 1 : -1));
    });

    stop();
    go(0, true);
    return { root: root, stop: stop };
  }

  Array.prototype.forEach.call(document.querySelectorAll("article.fc-case .fc-ex"), function (example) {
    var article = example.closest("article.fc-case");
    var data = DATA[example.id || article.id];
    var table = example.querySelector("table.fc-steps");
    if (!data || !table) return;
    var toggle = button("fc-view-toggle", null, "▶ ดูทีละขั้น");
    toggle.setAttribute("aria-expanded", "false");
    example.insertBefore(toggle, table);
    var view = null;
    toggle.addEventListener("click", function () {
      var open = toggle.getAttribute("aria-expanded") !== "true";
      if (open && !view) {
        view = player(data, example.id || article.id);
        example.insertBefore(view.root, table);
      }
      if (!open) view.stop();
      view.root.hidden = !open;
      example.classList.toggle("fc-stepping", open);
      toggle.setAttribute("aria-expanded", String(open));
      toggle.textContent = open ? "≡ ดูตารางทั้งหมด" : "▶ ดูทีละขั้น";
      if (open) view.root.focus({ preventScroll: true });
    });
  });
})();
