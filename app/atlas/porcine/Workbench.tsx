"use client";
import {offlinePictures,sitePath} from "../resources";
import {useEffect,useRef,useState} from "react";
import {Icon,Logo} from "../Icon";
import type {Catalog} from "../catalog";
import {VirtualDissection} from "../VirtualDissection";
import {specimenFor} from "../dissection";
import type {Look} from "../appearance";
import type {BenchRoute,BenchMethod} from "./benchRoute";
import {FreePanel} from "./FreePanel";
import {LayerPanel} from "./LayerPanel";
import {ModalCard} from "./BenchUI";
import "./workbench.css";

type Props={
 db:Catalog;look:Look;value:BenchRoute;switchMode:(n:BenchRoute)=>void;
 close:()=>void;back:string;
};
function Help({close,eye}:{close:()=>void;eye:boolean}){
 return <ModalCard title="实验台说明" close={close}>
  <article className="pe-manual">
   <h3>自主实验</h3>
   <p>打开标本库即可混放多件标本。每次选中手术刀时默认「局部划开」。沿表面短划，柔软表面会随刀尖分开。拖动时按 Esc 取消，可划直线或平缓曲线，松开鼠标后切口两端仍然相连。路径交叉、转弯过急或过于复杂时会取消这次划动。预览只估计开口，松开后按模型里的实际结构生成切面。点击「撑开切口」能调节最近一次局部划开的间距，翻转和放大观察内部。松开会保留原切缝，不增加样品或切割次数。需要分成两块时，先点「整块切分」，划线会延伸至该部位的两侧边界。选择「局部取块」后，点选或圈选表面，再调深度。外轮廓用凸多边形近似。底面按当前视线方向生成，薄的区域可能被贯穿。解剖剪在这里代表平行取片。它会生成两个切面，保留两侧和中间的组织。可继续切分任意一块。</p>
   <p>用镊子拖动样品，切换到「自由翻转」可单独转动一块，按住 Shift 可临时切换移动和翻转。点标记后再点表面，名称可以在面板中编辑。放大后可用右键平移。数字键 1 到 5 切换器械，Ctrl + Z 撤销，Ctrl + Shift + Z 重做。</p>
   <h3>第一视角</h3>
   <p>点「第一视角」托起选中的标本。拖动翻面，滚轮缩放。同源等比会保留同一标本分离前后的相对大小，镜头自动拉近。点尺子可改为适应手掌。模型缺少统一尺寸标定，不能按手掌估算实物大小。</p>
   <p>手持时选「镊子 → 提拉组织」，可在最新的切口边缘轻拖，单独拉开一侧，松开后回弹。其他柔软表面可拖出局部形变。形变只作视觉示意，不能用于推算受力。保留同一切口的两侧样品时，点「切口开合」可以对齐观察，拖动翻面，滑块控制分离程度。回看时不改变桌面记录。切换观察范围可将样品放回桌上。按 F 进入沉浸模式，右侧箭头可展开样品面板。点「清屏」或按 H 暂时隐藏操作栏，点右上角图标、按 H 或 Esc 恢复。再次按 Esc 可退出沉浸。</p>
   <h3>组合标本</h3>
   <p>在「添加标本」中选择「组合标本」。可以点模型表面，或从部位列表中选择藏在里面的结构。点「分离部位」后可单独翻转或标记，也能选多处一起取出。「可切」部位能直接原位切分。局部划开只作用于最先接触的部位，圈选优先使用圈中心的部位。预览时查看部位名，再决定是否取出。邻近组织不受影响。取下的块单独放在托盘，可从样品列表拿起。「重新组合」保留原位的缺口，不会补回切下的组织。</p>
   <h3>引导学习</h3>
   <p>选中样品后进入引导学习，使用同种标本的独立练习盘。切回自主实验可接着使用原来的桌面。{eye&&"猪眼样品另有预设切缘的分层演示，可从它的样品面板进入。"}</p>
   <h3>模型范围</h3>
   <p>这是离体标本的三维教学模拟。不同标本独立缩放，放入分样皿时会等比调整显示大小。桌面不提供长度测量。切开时以平面近似刀迹。多次切面交界处的微小纹理可能不连续。湿润感、弹性和材料分区为近似效果，未模拟完整的组织力学、液体流动和活体反应。</p>
   <p>在「自主实验」点「存档」或按 Ctrl + S 可在本机保存和读取样品、位置与标记。可开启标签页暂存，刷新后在「存档」中恢复。关闭标签页后暂存可能丢失，长期保留请导出实验文件。学习进度单独保存。实验台不会访问相机或串口。</p>
   {eye&&<><h3>猪眼模型参考{offlinePictures?"（需联网）":""}</h3>
   <div className="pe-refs">
    <a target="_blank" rel="noreferrer" href="https://pubmed.ncbi.nlm.nih.gov/21287191/">眼球与角膜尺寸</a>
    <a target="_blank" rel="noreferrer" href="https://pmc.ncbi.nlm.nih.gov/articles/PMC11936197/">晶状体形态</a>
    <a target="_blank" rel="noreferrer" href="https://pmc.ncbi.nlm.nih.gov/articles/PMC8086849/">玻璃体黏弹性</a>
    <a target="_blank" rel="noreferrer" href="https://pmc.ncbi.nlm.nih.gov/articles/PMC10982707/">视网膜与血管分布</a>
   </div></>}
   <a className="pe-old" href={sitePath("/lab")} target="_blank" rel="noreferrer"><Icon name="lab" size={16}/>{offlinePictures?"原实验台（需先启动本机主站）":"在新页打开原实验台"}</a>
  </article>
 </ModalCard>
}
export default function Workbench({db,look,value,switchMode,close,back}:Props){
 const {id}=value;
 // Legacy links could ask for a lamellar demonstration on any specimen.
 // Open an exercise for that specimen without switching it to a pig eye.
 const method=value.method==="layers"&&id!=="pig-eye"?"guided":value.method;
 const [initial]=useState(id),[selected,select]=useState(id);
 const [desk,remember]=useState<BenchRoute>({id,method:"free"});
 const eye=id==="pig-eye",free=method==="free",wide=free&&!!value.wide;
 const dialog=useRef<HTMLDialogElement>(null);
 const [help,setHelp]=useState(false);
 const [explored,visit]=useState(free),[layered,show]=useState(eye&&!free);
 const [detail,inspect]=useState<string>();
 const chosen=specimenFor(detail);
 const frame=(full:boolean,held:boolean)=>switchMode({id:initial,method:"free",...(full?{wide:true}:{}),...(held?{held:true}:{})});
 function mode(next:BenchMethod){
  if(next===method)return;
  if(next==="free"){visit(true);switchMode(desk);return}
  // The tray may contain several different specimens. Keep its original
  // component and camera alive while opening a lesson on the selected one.
  if(free)remember(value);
  const target=free?selected:id;
  if(target==="pig-eye")show(true);
  switchMode({id:target,method:next});
 }
 useEffect(()=>{
  const d=dialog.current!;
  d.showModal();return()=>d.close();
 },[]);
 return <dialog className="pe-root" ref={dialog} aria-label="自由实验台" data-method={method} data-wide={wide}
   onCancel={e=>{if(e.target!==e.currentTarget)return;e.preventDefault();if(wide)frame(false,!!value.held);else close()}}>
   <div className="pe-shell">
    <header className="pe-top">
     <div className="pe-title">
      <button className="pe-back" onClick={close} aria-label={back} title={back}><Icon name="left" size={17}/><span>{back}</span></button>
      <i/><Logo/><h1>虚拟解剖台</h1>
     </div>
     <nav className="pe-tabs pe-modes" aria-label="实验模式">
      <button aria-pressed={method!=="guided"} onClick={()=>mode("free")}><Icon name="lab" size={16}/>自主实验</button>
      <button aria-pressed={method==="guided"} onClick={()=>mode("guided")}><Icon name="book" size={16}/>引导学习</button>
     </nav>
     <button className="pe-flat pe-help" aria-label="实验台说明" onClick={()=>setHelp(true)}><Icon name="help"/><span>操作说明</span></button>
    </header>
    {explored&&<FreePanel initialHeld={value.held} wide={wide} frame={frame} active={free&&!chosen} id={initial} onSample={select} db={db} layers={()=>mode("layers")} inspect={inspect}/>}
    {!free&&!eye&&<FreePanel key={id} practice active={!chosen} wide={false} id={id} db={db} inspect={inspect}/>}
    {layered&&<LayerPanel active={!free&&eye} guided={method==="guided"} free={()=>mode("free")}/>}
    {help&&<Help eye={free?selected==="pig-eye":eye} close={()=>setHelp(false)}/>}
    {chosen&&<VirtualDissection db={db} specimen={chosen} choose={inspect} close={()=>inspect(undefined)} initial={look} backText="返回实验台"/>}
   </div>
 </dialog>
}
