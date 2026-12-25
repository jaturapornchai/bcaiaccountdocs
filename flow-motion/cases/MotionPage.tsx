"use client";

import { useLayoutEffect, useState } from "react";
import { FlowPlayer } from "../components/FlowPlayer.tsx";
import type { SoundName } from "../lib/sound.ts";
import { CasePlayer } from "./CasePlayer.tsx";
import { readCaseHash } from "./systems.ts";

/** ท้าย URL เป็นรหัสกรณี เช่น #pu-05 เปิดหน้าของกรณีนั้น นอกนั้นเปิดงานซื้อ งานขาย และต้นทุนตามเดิม */
export function MotionPage({ sounds, voices }: { sounds: SoundName[]; voices: string[] }) {
  const [place, setPlace] = useState<ReturnType<typeof readCaseHash>>(null);
  useLayoutEffect(() => {
    const read = () => setPlace(readCaseHash(location.hash));
    read();
    addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, []);
  return place ? <CasePlayer {...place} sounds={sounds} voices={voices} /> : <FlowPlayer sounds={sounds} voices={voices} />;
}
