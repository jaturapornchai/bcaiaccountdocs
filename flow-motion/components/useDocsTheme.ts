import { useEffect, useState } from "react";
import type { Theme } from "./scene/palette.ts";

// ใช้ชื่อเดียวกับ assets/theme.js ของคู่มือ เลือกสีที่หน้าใดก็ใช้ด้วยกัน
const KEY = "bc-docs-theme";

function savedTheme(): Theme {
  let saved: string | null = null;
  try { saved = localStorage.getItem(KEY); } catch {}
  if (saved === "light" || saved === "dark") return saved;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function useDocsTheme(): [Theme, (theme: Theme) => void] {
  const [theme, setTheme] = useState<Theme>("light");
  useEffect(() => setTheme(savedTheme()), []);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  return [theme, (next) => {
    setTheme(next);
    try { localStorage.setItem(KEY, next); } catch {}
  }];
}
