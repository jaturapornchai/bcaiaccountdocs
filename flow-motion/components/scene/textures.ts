import { CanvasTexture, SRGBColorSpace } from "three";

// วาดตัวหนังสือด้วย canvas ของเบราว์เซอร์ สระและวรรณยุกต์ไทยจึงวางถูกตำแหน่ง
const FONT = '"Sarabun", "Noto Sans Thai", "Leelawadee UI", "Segoe UI", Tahoma, sans-serif';

function paint(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("เบราว์เซอร์นี้วาดตัวหนังสือบนฉากไม่ได้");
  draw(ctx);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export const FLOOR_TEXT_RATIO = 3.5;

/** ชื่อเขตพิมพ์บนพื้น */
export function floorTextTexture(text: string, color: string): CanvasTexture {
  return paint(448, 128, (ctx) => {
    ctx.font = `700 84px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.fillText(text, 224, 68);
  });
}

/** เงาฟุ้งทรงรี เข้มตรงกลางแล้วจางหมดก่อนถึงขอบ */
export function softShadowTexture(): CanvasTexture {
  return paint(256, 256, (ctx) => {
    const shade = ctx.createRadialGradient(128, 128, 20, 128, 128, 128);
    shade.addColorStop(0, "rgba(14, 27, 23, 1)");
    shade.addColorStop(0.5, "rgba(14, 27, 23, .45)");
    shade.addColorStop(1, "rgba(14, 27, 23, 0)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 256, 256);
  });
}

/** หน้าเอกสาร: แถบสีบน รหัสตัวใหญ่ ชื่อเอกสาร และช่องลายเซ็น */
export function paperTexture(title: string, code: string, color: string): CanvasTexture {
  return paint(512, 672, (ctx) => {
    ctx.fillStyle = "#fffefb";
    ctx.fillRect(0, 0, 512, 672);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 512, 44);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    fitText(ctx, code, 256, 168, 420, 168);
    ctx.fillStyle = "#0e1b17";
    fitText(ctx, title, 256, 318, 456, 84);
    ctx.fillStyle = "#d9dfdb";
    [412, 458, 504].forEach((y, index) => ctx.fillRect(56, y, index === 2 ? 220 : 400, 12));
    ctx.fillStyle = color;
    ctx.fillRect(326, 606, 130, 8);
  });
}

function fitText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, size: number) {
  ctx.font = `800 ${size}px ${FONT}`;
  const wide = ctx.measureText(text).width;
  if (wide > width) ctx.font = `800 ${Math.floor((size * width) / wide)}px ${FONT}`;
  ctx.fillText(text, x, y);
}

export function stampTexture(): CanvasTexture {
  return paint(384, 384, (ctx) => {
    ctx.translate(192, 192);
    ctx.rotate(-0.22);
    ctx.strokeStyle = "#15803d";
    ctx.fillStyle = "rgba(240, 253, 244, 0.94)";
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.arc(0, 0, 168, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#15803d";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    fitText(ctx, "อนุมัติ", 0, 8, 270, 112);
  });
}
