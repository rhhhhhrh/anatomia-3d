import type { Metadata } from "next";
import Link from "next/link";
import { Icon, Logo } from "../atlas/Icon";
import ColorPenPreview from "../components/ColorPenPreview";
import "./pen.css";

export const metadata: Metadata = {
  title: "红笔跟随 · ANATOMIA",
  description: "在本机识别笔的颜色，校准后观察虚拟刀具如何在平面上跟随笔端移动。",
};

export default function Page() {
  return (
    <main className="pen-page">
      <header className="pen-header">
        <div className="pen-brand"><Logo /><b>ANATOMIA</b></div>
        <h1><Icon name="pen" />红笔跟随</h1>
        <Link href="/" prefetch={false} aria-label="返回解剖平台首页" className="pen-back">
          <Icon name="left" size={16} />返回图谱
        </Link>
      </header>
      <ColorPenPreview />
    </main>
  );
}
