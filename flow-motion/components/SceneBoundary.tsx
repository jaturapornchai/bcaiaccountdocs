import { Component } from "react";
import type { ReactNode } from "react";

/** เครื่องที่วาดภาพสามมิติไม่ได้ ยังเดินดูขั้นตอนและผลลัพธ์ได้ครบ */
export class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <p className="scene-message">เครื่องนี้แสดงภาพสามมิติไม่ได้ แต่ยังกดเดินหน้าดูคำอธิบายและผลลัพธ์ได้ครบทุกขั้น</p>;
  }
}
