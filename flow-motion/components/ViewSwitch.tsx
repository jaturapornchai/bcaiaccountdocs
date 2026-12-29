import { useEffect, useState } from "react";

const VIEW_KEY = "bc-case-view";
/** ดูแบบสอน (ฉากสามมิติ) หรือ Flow เอกสาร จำไว้ใช้กับกรณีถัดไป */
export function useChart(): [boolean, (on: boolean) => void] {
  const [chart, setChart] = useState(false);
  useEffect(() => { try { setChart(localStorage.getItem(VIEW_KEY) === "chart"); } catch {} }, []);
  return [chart, (on) => {
    setChart(on);
    try { localStorage.setItem(VIEW_KEY, on ? "chart" : "teach"); } catch {}
  }];
}

export function ViewSwitch({ chart, onChange }: { chart: boolean; onChange: (chart: boolean) => void }) {
  return (
    <div className="view-switch" role="group" aria-label="รูปแบบการดู">
      <button type="button" aria-pressed={!chart} onClick={() => onChange(false)}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2 18 6.5v7L10 18 2 13.5v-7zM2 6.5l8 4.5 8-4.5M10 11v7" /></svg>แบบสอน
      </button>
      <button type="button" aria-pressed={chart} onClick={() => onChange(true)}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 3h6v5H2zM12 12h6v5h-6zM12 3h6v5h-6zM8 5.500h4M15 8v4" /></svg>Flow เอกสาร
      </button>
    </div>
  );
}
