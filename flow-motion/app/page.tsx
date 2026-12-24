import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { FlowPlayer } from "../components/FlowPlayer.tsx";
import { SOUNDS } from "../lib/sound.ts";
import type { SoundName } from "../lib/sound.ts";

// อ่านตอน build เท่านั้น เสียงที่ยังไม่ได้สร้างจะไม่ถูกเรียกจากหน้าเว็บ
const sounds = (Object.keys(SOUNDS) as SoundName[])
  .filter((name) => existsSync(join(process.cwd(), "public", "sounds", `${name}.mp3`)));
const voiceFolder = join(process.cwd(), "public", "voice");
const voices = existsSync(voiceFolder)
  ? readdirSync(voiceFolder).filter((name) => name.endsWith(".mp3")).map((name) => name.slice(0, -4))
  : [];

export default function Page() {
  return <FlowPlayer sounds={sounds} voices={voices} />;
}
