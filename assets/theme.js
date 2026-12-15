(function () {
  "use strict";

  var key = "bc-docs-theme";
  var system = window.matchMedia("(prefers-color-scheme: dark)");
  var choice = null;
  var switcher;

  function setTheme(value) {
    choice = value === "light" || value === "dark" ? value : null;
    var active = choice || (system.matches ? "dark" : "light");
    document.documentElement.dataset.theme = active;
    if (!switcher) return;
    switcher.querySelectorAll("button").forEach(function (button) {
      button.setAttribute("aria-pressed", String(button.dataset.mode === active));
    });
  }

  // กำหนดสีก่อนเบราว์เซอร์วาดหน้า และยังสลับได้เมื่อปิดการจัดเก็บข้อมูล
  try {
    choice = localStorage.getItem(key);
  } catch {}
  setTheme(choice);
  system.addEventListener("change", function () {
    if (!choice) setTheme(null);
  });
  window.addEventListener("storage", function (event) {
    if (event.key === key || event.key === null) setTheme(event.newValue);
  });

  document.addEventListener("DOMContentLoaded", function () {
    var header = document.querySelector("header");
    var title = header && header.querySelector("h1");
    if (!title) return;
    var printButton = header.querySelector("#print");
    var row = document.createElement("div");
    row.className = printButton ? "docs-tools" : "docs-heading";
    var anchor = printButton || title;
    anchor.before(row);
    row.appendChild(anchor);
    switcher = document.createElement("div");
    switcher.className = "docs-theme";
    switcher.setAttribute("role", "group");
    switcher.setAttribute("aria-label", "โหมดสีคู่มือ");
    ["light", "dark"].forEach(function (mode) {
      var button = document.createElement("button");
      button.type = "button";
      button.dataset.mode = mode;
      button.textContent = mode === "light" ? "สว่าง" : "มืด";
      button.addEventListener("click", function () {
        setTheme(mode);
        try { localStorage.setItem(key, mode); } catch {}
      });
      switcher.appendChild(button);
    });
    row.appendChild(switcher);
    setTheme(choice);
  });
})();
