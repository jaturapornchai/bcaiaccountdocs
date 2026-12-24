import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "ดูงานซื้อ งานขาย และการคำนวณต้นทุนทีละขั้น · BC Ai Account",
  description: "ภาพเคลื่อนไหวของงานซื้อ งานขาย และต้นทุนสินค้า 6 วิธี พร้อมวิธีคำนวณ ยอดสต็อก และบัญชีทุกขั้น",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="th" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
