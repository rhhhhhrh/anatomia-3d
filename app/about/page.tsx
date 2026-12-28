import Link from "next/link";

export default function AboutPage() {
  return <main style={{ padding: 40, fontFamily: "sans-serif" }}><h1>ANATOMIA 路由卸载测试页</h1><p>此页不创建 WebGL 场景，用于验证返回主页面时组件能够干净地重新初始化。</p><Link href="/">返回 3D 解剖台</Link></main>;
}
