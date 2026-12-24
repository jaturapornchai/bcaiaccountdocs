import type { NextConfig } from "next";

// สร้างเป็นไฟล์นิ่งใน out/ แล้วให้ preview.py ของคู่มือเปิดที่ /flow-motion/
const config: NextConfig = {
  output: "export",
  basePath: "/flow-motion",
  transpilePackages: ["three"],
};

export default config;
