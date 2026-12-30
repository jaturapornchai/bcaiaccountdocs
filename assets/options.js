// หน้าตัวเลือกของระบบ (flow/options.html): กรองตามเรื่อง ลองเปลี่ยนค่า ตรวจข้อขัดกัน และแสดงค่าที่ตัวอย่างต้องตั้ง
(function () {
  "use strict";
  var data = JSON.parse(document.getElementById("op-data").textContent);
  var all = function (selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); };
  var articles = all("article.op");
  var status = document.getElementById("op-status");
  var made = function (tag, text, cls) {
    var node = document.createElement(tag);
    if (text) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  var nameOf = function (op) { return document.querySelector("#" + op + " h4").lastChild.textContent.trim(); };
  var linkTo = function (op) {
    var a = made("a", nameOf(op));
    a.href = "#" + op;
    return a;
  };
  var value = function (op) { return document.querySelector('input[name="' + op + '"]:checked').value; };

  function refresh() {
    var hits = 0;
    articles.forEach(function (article) {
      var box = article.querySelector(".op-now");
      box.hidden = true;
      box.textContent = "";
      var item = document.querySelector('.op-index [data-op="' + article.id + '"] em');
      var chosen = article.querySelector("input:checked");
      item.textContent = chosen.value;
      item.dataset.changed = !chosen.defaultChecked;
    });
    data.clashes.forEach(function (clash, index) {
      var ops = Object.keys(clash.when);
      var on = ops.every(function (op) { return value(op) === clash.when[op]; });
      document.getElementById("clash-" + (index + 1)).dataset.on = on;
      if (!on) return;
      hits += 1;
      ops.forEach(function (op, at) {
        var box = document.querySelector("#" + op + " .op-now");
        var line = made("p");
        var other = ops[1 - at];
        line.append(made("b", clash.kind), " กับ ", linkTo(other), " = " + clash.when[other] + ": " + clash.what + " ", made("span", "ทางแก้: " + clash.fix));
        box.appendChild(line);
        box.hidden = false;
      });
    });
    status.textContent = "";
    status.dataset.hits = hits;
    if (hits) {
      var a = made("a", "พบ " + hits + " ข้อที่ควรดู");
      a.href = "#clashes";
      status.append("ค่าที่เลือกอยู่: ", a);
    } else status.append("ค่าที่เลือกอยู่: ไม่พบข้อขัดกัน");
    if (all("article.op input:checked").some(function (input) { return !input.defaultChecked; })) {
      var back = made("button", "กลับเป็นค่าปกติ");
      back.type = "button";
      back.onclick = function () {
        all("article.op input").forEach(function (input) { input.checked = input.defaultChecked; });
        refresh();
      };
      status.append(" ", back);
    }
  }

  var pick = document.getElementById("op-pick");
  /** เลือกเมนู: เหลือเฉพาะ option ที่เมนูนั้นตั้งได้ ค่าว่าง = ทุกเมนู */
  function byMenu(menu) {
    var ops = data.menus[menu];
    filter("");
    pick.value = ops ? menu : "";
    document.body.dataset.menu = ops ? menu : "";
    all(".op-paper").forEach(function (card) { card.hidden = card.id !== menu; });
    all('.op-menu a').forEach(function (a) { a.setAttribute("aria-current", String(a.hash === "#" + menu)); });
    if (!ops) return;
    show(function (article) { return ops.indexOf(article.id) >= 0; });
  }

  function filter(topic) {
    document.body.dataset.menu = "";
    pick.value = "";
    all(".op-paper").forEach(function (card) { card.hidden = true; });
    all('.op-menu a').forEach(function (a) { a.setAttribute("aria-current", "false"); });
    all(".op-bar [data-topic]").forEach(function (button) { button.setAttribute("aria-pressed", button.dataset.topic === topic); });
    show(function (article) { return !topic || article.dataset.topics.split(" ").indexOf(topic) >= 0; });
  }

  function show(wanted) {
    articles.forEach(function (article) {
      article.hidden = !wanted(article);
      document.querySelector('.op-index [data-op="' + article.id + '"]').hidden = article.hidden;
    });
    all(".op-group, .op-tab:has(article), .op-in-group, .op-index details").forEach(function (group) {
      group.hidden = !group.querySelector("article:not([hidden]), [data-op]:not([hidden])");
    });
    all(".op-index details").forEach(function (group) {
      group.querySelector("summary span").textContent = all("[data-op]:not([hidden])", group).length;
    });
  }

  /** มาจากตัวอย่าง: ตั้งค่าให้ตรงกับตัวอย่างนั้น แล้วบอกว่าต้องตั้งอะไร */
  function showExample(ex) {
    var sets = data.uses[ex];
    if (!sets) return;
    var box = document.getElementById("op-need");
    var list = made("ul");
    Object.keys(sets).forEach(function (op) {
      var article = document.getElementById(op);
      var many = sets[op].split("|");
      article.dataset.need = true;
      var item = made("li");
      item.append(sets[op] === "*" ? "เกี่ยวข้อง " : made("b", many.length > 1 ? "เทียบ " + many.join(" กับ ") : many[0]), " ", linkTo(op));
      list.appendChild(item);
      if (sets[op] === "*") return;
      all("input", article).forEach(function (input) { if (input.value === many[many.length - 1]) input.checked = true; });
    });
    var play = made("a", "▶ " + ex + " " + data.titles[ex]);
    play.href = "../flow-motion/?play#" + ex;
    var title = made("h2", "ตัวเลือกของตัวอย่าง ");
    title.appendChild(play);
    box.append(title, list);
    box.hidden = false;
  }

  document.addEventListener("change", function (event) { if (event.target.closest("article.op")) refresh(); });
  document.addEventListener("click", function (event) {
    var button = event.target.closest("button[data-topic]");
    if (button) {
      filter(button.dataset.topic);
      if (/^#(doc-|papers)/.test(location.hash)) history.replaceState(null, "", location.pathname + location.search);
    }
    // กดเมนูที่เลือกอยู่ซ้ำ ที่อยู่ไม่เปลี่ยน จึงต้องกรองเอง
    var menu = event.target.closest('a[href^="#doc-"], a[href="#papers"]');
    if (menu && menu.hash === location.hash) follow();
    var link = event.target.closest('a[href^="#op-"]');
    if (link && link.hash === location.hash) follow();
  });
  // ลิงก์ตัวอย่างในหน้านี้เปิดอนิเมชั่นของตัวอย่างนั้นตรงๆ
  all(".op-ex").forEach(function (a) { a.href = "../flow-motion/?play#" + a.dataset.ex; });
  showExample(new URLSearchParams(location.search).get("ex"));
  pick.addEventListener("change", function () { location.hash = pick.value || "papers"; });
  filter("");
  refresh();
  function follow() {
    var target = location.hash && document.getElementById(location.hash.slice(1));
    if (!target) return;
    if (target.dataset.topic) { filter(target.dataset.topic); return; }
    if (data.menus[target.id] || target.id === "papers") byMenu(target.id);
    else if (!target.offsetParent) byMenu(""); // ถูกกรองซ่อนอยู่ ต้องเห็นปลายทางเสมอ
    target.scrollIntoView();
  }
  window.addEventListener("hashchange", follow);
  follow();
})();
