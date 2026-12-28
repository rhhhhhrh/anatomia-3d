import type { Metadata } from "next";
import "./globals.css";
import "./phase2.css";
import "./phase2-controls.css";
import "./flow.css";
import "./flow-layout.css";
import "./clipping.css";
import "./workspace.css";
import "./camera-controls.css";

export const metadata: Metadata = { title: "ANATOMIA · 3D 解剖图谱", description: "在交互式三维图谱中探索人体和动物的结构，切换系统、定位器官、练习辨认并保存学习笔记。" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="zh-CN"><body>{children}</body></html>; }
