// สร้างเสียงประกอบและเสียงบรรยายไทยด้วย ElevenLabs รันด้วย npm run sounds
// สร้างเฉพาะไฟล์ที่ยังไม่มี เครดิตหมดกลางทางให้รันซ้ำภายหลัง จะทำต่อจากที่ค้าง
// อยากได้เสียงประกอบใดใหม่ให้ใส่ชื่อต่อท้าย เช่น npm run sounds -- box coin
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { allLines, spoken, voiceFile } from "../lib/narration.ts";
import { SOUNDS } from "../lib/sound.ts";
import type { SoundName } from "../lib/sound.ts";

const API = "https://api.elevenlabs.io";
const FORMAT = "output_format=mp3_44100_128";
const SOUND_MODEL = "eleven_text_to_sound_v3";
const SOUND_CREDITS_PER_SECOND = 40;
// รุ่น Turbo คิดครึ่งเครดิตต่อตัวอักษร ทำครบทุกประโยคได้ในโควตาฟรีหนึ่งเดือน
const VOICE_MODEL = "eleven_v4_turbo";
const VOICE_CREDITS_PER_LETTER = 0.5;
const SOUND_FOLDER = new URL("../public/sounds/", import.meta.url);
const VOICE_FOLDER = new URL("../public/voice/", import.meta.url);
/** เสียงผู้บรรยายที่เลือกไว้ครั้งแรก ประโยคที่เพิ่มภายหลังจึงเป็นคนเดียวกัน ลบไฟล์นี้เมื่ออยากเลือกใหม่ */
const NARRATOR = new URL("./narrator.json", import.meta.url);
/** กุญแจกลางของเครื่องที่โปรเจกต์วิดีโออื่นใช้ร่วมกัน อยู่นอกโปรเจกต์จึงไม่หลุดเข้า git */
const KEY_FILE = `${process.env.LOCALAPPDATA}/BotPress/elevenlabs.key`;

interface Narrator { id: string; name: string }
interface Voice { voice_id: string; name: string; labels?: Record<string, string>; verified_languages?: { language: string }[] | null }

/** กุญแจอยู่ในหน่วยความจำเท่านั้น ไม่แสดงบนจอและไม่เขียนลงไฟล์ */
async function askKey(): Promise<string> {
  const saved = process.env.ELEVENLABS_API_KEY?.trim();
  if (saved) return saved;
  if (existsSync(KEY_FILE)) return readFileSync(KEY_FILE, "utf8").trim();
  if (!process.stdin.isTTY) throw new Error("ยังไม่มีกุญแจ ElevenLabs ให้รัน npm run sounds ในหน้าต่างคำสั่งแล้ววางกุญแจ");
  process.stdout.write("วางกุญแจ ElevenLabs แล้วกด Enter (ตัวอักษรจะไม่แสดง): ");
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
  const prompt = createInterface({ input: process.stdin, output: silent, terminal: true });
  const key = (await prompt.question("")).trim();
  prompt.close();
  console.log();
  if (!key) throw new Error("ไม่ได้ใส่กุญแจ");
  return key;
}

async function call(path: string, key: string, body?: object): Promise<Response> {
  const response = await fetch(API + path, {
    method: body ? "POST" : "GET",
    headers: { "xi-api-key": key, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(90_000),
  });
  if (!response.ok) throw new Error(`ElevenLabs ตอบ ${response.status} ${(await response.text()).slice(0, 300)}`);
  return response;
}

async function save(response: Response, file: URL) {
  if (!response.headers.get("content-type")?.startsWith("audio/")) throw new Error("คำตอบไม่ใช่ไฟล์เสียง");
  mkdirSync(new URL("./", file), { recursive: true });
  writeFileSync(file, Buffer.from(await response.arrayBuffer()));
}

async function chooseNarrator(key: string): Promise<Narrator> {
  if (existsSync(NARRATOR)) return JSON.parse(readFileSync(NARRATOR, "utf8")) as Narrator;
  const { voices } = await (await call("/v2/voices?page_size=100", key)).json() as { voices: Voice[] };
  const thai = voices.filter((voice) => voice.verified_languages?.some(({ language }) => language === "th"));
  const choices = (thai.length ? thai : voices).slice(0, 20);
  if (!choices.length) throw new Error("บัญชีนี้ยังไม่มีเสียงให้เลือก ให้เพิ่มเสียงในเว็บ ElevenLabs ก่อน");
  console.log(thai.length ? "เสียงที่ ElevenLabs รับรองภาษาไทย" : "บัญชีนี้ไม่มีเสียงที่รับรองภาษาไทย เลือกจากเสียงทั่วไปได้ รุ่นที่ใช้พูดไทยได้ทุกเสียง");
  choices.forEach(({ name, labels }, index) => console.log(`${index + 1}. ${name} ${Object.values(labels ?? {}).join(", ")}`));
  if (!process.stdin.isTTY) throw new Error("ให้รันในหน้าต่างคำสั่งเพื่อเลือกเสียงผู้บรรยาย");
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await prompt.question("พิมพ์เลขเสียงผู้บรรยายแล้วกด Enter (ไม่พิมพ์ = 1): ")).trim() || "1";
  prompt.close();
  const chosen = choices[Number(answer) - 1];
  if (!chosen) throw new Error(`ไม่มีเสียงเลขที่ ${answer}`);
  const narrator = { id: chosen.voice_id, name: chosen.name };
  writeFileSync(NARRATOR, `${JSON.stringify(narrator)}\n`);
  return narrator;
}

async function main() {
  const asked = process.argv.slice(2);
  const names = Object.keys(SOUNDS) as SoundName[];
  const unknown = asked.filter((name) => !Object.hasOwn(SOUNDS, name));
  if (unknown.length) throw new Error(`ไม่มีเสียงชื่อ ${unknown.join(", ")} เลือกได้: ${names.join(", ")}`);
  const soundFile = (name: SoundName) => new URL(`${name}.mp3`, SOUND_FOLDER);
  const lineFile = (line: string) => new URL(`${voiceFile(line)}.mp3`, VOICE_FOLDER);
  const sounds = asked.length ? (asked as SoundName[]) : names.filter((name) => !existsSync(soundFile(name)));
  const lines = asked.length ? [] : allLines().filter((line) => !existsSync(lineFile(line)));
  if (!sounds.length && !lines.length) return console.log("มีเสียงครบแล้ว");

  const letters = lines.reduce((sum, line) => sum + spoken(line).length, 0);
  const credits = sounds.reduce((sum, name) => sum + SOUNDS[name].seconds, 0) * SOUND_CREDITS_PER_SECOND + letters * VOICE_CREDITS_PER_LETTER;
  console.log(`จะสร้างเสียงประกอบ ${sounds.length} เสียง และเสียงบรรยาย ${lines.length} ประโยค (${letters} ตัวอักษร) ใช้ประมาณ ${Math.ceil(credits)} เครดิต`);
  const key = await askKey();
  const narrator = lines.length ? await chooseNarrator(key) : undefined;
  // ทีละไฟล์ เพราะแต่ละแพ็กเกจจำกัดจำนวนที่สร้างพร้อมกัน
  for (const name of sounds) {
    const { prompt, seconds } = SOUNDS[name];
    await save(await call(`/v1/sound-generation?${FORMAT}`, key, {
      text: prompt, duration_seconds: seconds, prompt_influence: 0.6, model_id: SOUND_MODEL,
    }), soundFile(name));
    console.log(`ได้เสียงประกอบ ${name}`);
  }
  for (const [index, line] of lines.entries()) {
    await save(await call(`/v1/text-to-speech/${encodeURIComponent(narrator!.id)}?${FORMAT}`, key, {
      text: spoken(line), model_id: VOICE_MODEL, language_code: "th",
    }), lineFile(line));
    console.log(`ได้เสียงบรรยาย ${index + 1}/${lines.length} ${line.slice(0, 50)}`);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
