import fs from "node:fs/promises";
import path from "node:path";

export async function portableNotes(root,gallery){
 const licenses=[];
 const project=JSON.parse(await fs.readFile(path.join(root,"package.json"),"utf8"));
 if(project.name==="anatomia-3d"&&project.license==="MIT"){
  const notice=await fs.readFile(path.join(root,"LICENSE"),"utf8");
  licenses.push("ANATOMIA 原创源代码 · https://github.com/rhhhhhrh/anatomia-3d\n"+notice.trim());
 }
 for(const name of ["react","react-dom","scheduler","three","tailwindcss"]){
  const folder=path.join(root,"node_modules",name);
  const version=JSON.parse(await fs.readFile(path.join(folder,"package.json"),"utf8")).version;
  const license=await fs.readFile(path.join(folder,"LICENSE"),"utf8");
  licenses.push(name+" "+version+"\n"+license.trim());
 }
 const guide=`ANATOMIA · 离线版

如使用压缩包，请先完整解压。保持“打开3D解剖.html”和 ANATOMIA 文件夹在一起，用新版 Chrome 或 Edge 打开网页。无需安装插件或启动服务器。打开图谱右上方的「离线版」可检查本地模型与缩略图。

图谱、动物图鉴、课程和虚拟解剖都能在断网时使用，跨天不会过期。首次打开模型时请等待读取完成。浏览器无法使用显卡时，会改用兼容渲染，画面细节和速度有所不同。红笔预览与原实验台需启动本机主站。外部参考链接需联网。

自主实验
图谱上方的「虚拟解剖」直接进入第一视角。「全台」可查看整张实验台。「添加标本」可换样品或放入多件标本。左键拖动翻面，滚轮缩放，右键平移，按 Shift 拖动环视。F 切换沉浸模式，H 隐藏或显示操作栏。「切面精察」可单独查看标本及其切面。

「引导学习」使用独立练习盘，返回「自主实验」可以继续之前的实验。也可从学习中心的「标本练习」按名称找标本。猪眼的预设分层演示在选中猪眼后的样品面板中，可单独观察晶状体和玻璃体。

实验存档
按 Ctrl+S 打开存档。开启暂存后，本标签页保留一份最近完成的实验。刷新后点「恢复暂存」。关闭标签页后暂存可能丢失。需要跨天或换电脑继续时，可用「导出当前实验」另存为 JSON 文件，之后在「从文件打开」里选择它。文件包含自填标题和标记，不含学习笔记。移动网页不会同时迁移浏览器存档。

学习记录
在「我的学习」中使用「导出学习记录」，备份收藏、个人笔记、已完成的课程与续学位置。换电脑、换浏览器或移动网页后，选择「导入学习记录」查看合并预览。已有笔记默认保留。勾选需要替换的笔记后，点「确认合并」。学习记录文件含个人笔记，请妥善保管。

模型经过简化，切面、接触、回弹与材质是三维教学模拟，不能用于诊疗、测量或真实操作指导。

人体图谱

BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International

原始许可 https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html · 许可更新记录 https://dbarchive.biosciencedbc.jp/update_histories/180 · CC BY 4.0 https://creativecommons.org/licenses/by/4.0/

项目选取 BodyParts3D 4.0 的部分结构，合并网格、调整显示颜色、生成标注和预览图，并转换为 GLB。部分心肺细节为教学示意。各条目的源 ID 见 同目录的 ${gallery}/sources.json。

动物图谱

- Rat Skeleton https://3d.nih.gov/entries/3DPX-000361 由 rednasnai 提供，NIH 3D 3DPX-000361 v2，CC BY。保留原始三角面，重新定向、分区、着色并生成预览图。分区边界为近似值，扫描范围不覆盖完整的尾部及后足远端。
- Frog Dissection Kit https://3d.nih.gov/entries/268?version=2 由 Meghan McCarthy 提供，NIH 3D 3DPX-000268 v2，CC BY。项目重新定向、着色并制作预览图，蛙体外壳和内脏组合各自保留为单独条目。
- 鲤鱼、成蛙分层图、家鸽、蝗虫和陆正蚓为 ANATOMIA 自行编写的三维教学模型。模型做了比例、位置与细节简化。课程附有各自的参考阅读链接。

软件组件

`;
 return ("\uFEFF"+guide+licenses.join("\n\n")+"\n").replace(/\r?\n/g,"\r\n");
}
