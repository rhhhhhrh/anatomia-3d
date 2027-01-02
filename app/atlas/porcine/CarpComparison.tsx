"use client";
import {useEffect,useRef,useState,type CSSProperties,type PointerEvent} from "react";
import type {Catalog} from "../catalog";
import {Icon} from "../Icon";
import {CarpViewer,wholePlate,crop,pinch,type SurveyKind} from "./CarpViewer";
import {originalPose} from "./CarpProjection";
import {carpRecord} from "./carpRecords";
import {mae,overlap,type PixelStats} from "./carpMeter";
import type {CarpPose} from "./assemblyCatalog";
import type {Take} from "./carpContour";

const plates={
 broadside:{label:"全身侧照",link:"https://commons.wikimedia.org/wiki/File%3ACommon_Carp_%28Cyprinus_carpio%29_%282%29_%2851222524751%29.jpg"},
 detail:{label:"高清近照",link:"https://www.fws.gov/media/common-carp-10"},
 reverse:{label:"反侧全身照",link:"https://commons.wikimedia.org/wiki/File:Common_Carp_(Cyprinus_carpio)_(51022534501).jpg"},
 heldOut:{label:"异角度验证照",link:"https://commons.wikimedia.org/wiki/File%3ACommon_Carp_%28Cyprinus_carpio%29_%281%29_%2851222524826%29.jpg"}
};
const takes=Object.keys(plates) as Take[];
const formats={split:"拉帘对照",photo:"实拍",render:"三维",diff:"差异图"};
type Mode=keyof typeof formats;
type Point={id:number;x:number;y:number};
type Drag=Point&{second?:Point;touch:boolean;action:"pan"|"turn"|"wipe"};
const count=(x:number)=>x.toLocaleString("en-US");
const limit=(x:number,top:number)=>Math.max(-top,Math.min(top,x));
const fault=(e:unknown)=>e instanceof Error?e.message:"读取失败";
function Metrics({stats}:{stats:PixelStats}){
 const {subject,frame}=stats;
 const difference=mae(subject);
 return <dl className="cp-metrics" aria-label="原机位测量结果">
  <div><dt>轮廓重叠</dt><dd>{(100*overlap(stats)).toFixed(2)}%</dd></div>
  <div><dt>通道平均误差</dt><dd>{difference===null?"—":difference===0?"0":difference<.005?"< 0.005":difference.toFixed(2)}<small> / 255</small></dd></div>
  <div><dt>标本一致像素</dt><dd>{count(subject.pixels-subject.changed)}<small> / {count(subject.pixels)}</small></dd></div>
  <div><dt>整幅差异像素</dt><dd>{count(frame.changed)}<small> / {count(frame.pixels)}</small></dd></div>
 </dl>;
}

export default function CarpComparison({db,first,startFolded=false,intact,close,inspect}:{
 db:Catalog;first:Take;startFolded?:CarpPose;intact:boolean;close:()=>void;inspect:(pose:CarpPose)=>void;
}){
 const dialog=useRef<HTMLDialogElement>(null),area=useRef<HTMLDivElement>(null);
 const photo=useRef<HTMLCanvasElement>(null),model=useRef<HTMLCanvasElement>(null);
 const view=useRef<CarpViewer|null>(null),drag=useRef<Drag|null>(null);
 const [take,setTake]=useState(first),[kind,setKind]=useState<SurveyKind>("native");
 const [folded,fold]=useState<CarpPose>(startFolded);
 const [mode,setMode]=useState<Mode>("split"),[wipe,split]=useState(50);
 const [loaded,storePhoto]=useState(false),[ready,setReady]=useState(false);
 const [error,report]=useState(""),[retry,reset]=useState(0);
 const [stats,setStats]=useState<PixelStats>(),[progress,setProgress]=useState<number>();
 const [pose,setPose]=useState(originalPose),[viewport,frame]=useState(wholePlate);
 const {width,height}=carpRecord[take],source=plates[take];
 const working=progress!==undefined,registered=kind==="registered";
 const present=ready?mode:"photo",turned=!!(pose.yaw||pose.pitch||pose.light);
 const rendered=present==="render"||present==="split";
 const zoom=viewport.zoom;
 const same=intact&&folded===startFolded;
 const preparation=folded==="arched"?"弯尾":folded?"收鳍":"展鳍";
 const title=registered?"按原片重建":kind==="legacy"?"初版模型":"实验台模型";
 const fine=() => {setPose(originalPose);frame(wholePlate);split(50)};
 const measure=async()=>{
  const viewer=view.current;
  if(!viewer||!ready||working)return;
  if(stats){fine();setMode("diff");return}
  setProgress(0);setPose(originalPose);report("");
  try{
   const next=await viewer.measure(setProgress);
   if(view.current===viewer){setStats(next);setMode("diff")}
  }catch(e){
   if(view.current===viewer&&!(e instanceof Error&&e.name==="AbortError"))report(fault(e));
  }finally{if(view.current===viewer)setProgress(undefined)}
 };
 const change=(next:Take,select:SurveyKind,tuck=folded)=>{
  if(working||next===take&&select===kind&&tuck===folded&&!error)return;
  drag.current=null;
  report("");setStats(undefined);setReady(false);setMode("split");
  if(next!==take)storePhoto(false);
  // Between the real decks keep the inspected detail in place.
  if(next!==take||registered||select==="registered")fine();
  fold(tuck);setTake(next);setKind((next==="heldOut"||next==="reverse")&&select==="registered"?"native":select);reset(x=>x+1);
 };
 useEffect(()=>{
  const d=dialog.current!,f=area.current!;
  d.showModal();
  d.querySelector<HTMLButtonElement>('.cp-header [aria-pressed="true"]')?.focus({preventScroll:true});
  const viewer=view.current=new CarpViewer(db,f,photo.current!,model.current!,()=>{
   setReady(false);report("图形连接中断，仍可查看原片。");
  });
  const wheel=(e:WheelEvent)=>{
   e.preventDefault();
   const r=f.getBoundingClientRect();
   const factor=Math.exp(limit(-e.deltaY*(e.deltaMode ? .035 : .0017),.85));
   frame(v=>crop(v,(e.clientX-r.left)/r.width-.5,(e.clientY-r.top)/r.height-.5,factor));
  };
  f.addEventListener("wheel",wheel,{passive:false});
  return()=>{f.removeEventListener("wheel",wheel);viewer.dispose();view.current=null;d.close()};
 },[db]);
 useEffect(()=>{
  let active=true;
  const viewer=view.current!;
  viewer.select(take,kind,()=>{if(active)storePhoto(true)},folded).then(ok=>{
   if(active){setReady(ok);if(!ok)report("本机无法启动 WebGL 2，当前只显示原片。")}
  }).catch(e=>{if(active)report(fault(e))});
  return()=>{active=false};
 },[take,kind,retry,db,folded]);
 useEffect(()=>{
  view.current?.show(viewport,pose);view.current?.paint(present==="diff");
 },[viewport,pose,present,ready]);
 useEffect(()=>{
  const url=new URL(location.href);
  if(url.searchParams.get("bench")!=="fish")return;
  url.searchParams.set("carpPhoto",take);
  if(url.href!==location.href)history.replaceState(history.state,"",url);
  return()=>{
   const current=new URL(location.href);
   if(current.searchParams.has("carpPhoto")){
    current.searchParams.delete("carpPhoto");
    history.replaceState(history.state,"",current);
   }
  };
 },[take]);
 const mark=(a:Point,b:Point,r:DOMRect)=>({
  x:((a.x+b.x)*.5-r.left)/r.width-.5,y:((a.y+b.y)*.5-r.top)/r.height-.5,
  distance:Math.hypot(b.x-a.x,b.y-a.y)
 });
 const move=(e:PointerEvent<HTMLDivElement>)=>{
  const d=drag.current;if(!d)return;
  const r=e.currentTarget.getBoundingClientRect();
  if(!r.width||!r.height)return;
  if(d.second){
   const finger=d.id===e.pointerId?d:d.second.id===e.pointerId?d.second:null;
   if(!finger)return;
   const start=mark(d,d.second,r);
   finger.x=e.clientX;finger.y=e.clientY;
   const end=mark(d,d.second,r);
   frame(v=>pinch(v,start,end));
   return;
  }
  if(e.pointerId!==d.id)return;
  const u=(e.clientX-d.x)/r.width,v=(e.clientY-d.y)/r.height;
  if(d.action==="wipe")split(Math.max(2,Math.min(98,(e.clientX-r.left)/r.width*100)));
  else if(d.action==="pan")frame(p=>crop(p,u,v));
  else setPose(p=>({...p,yaw:limit(p.yaw+u*98,registered?19:62),pitch:limit(p.pitch+v*60,registered?13:34)}));
  d.x=e.clientX;d.y=e.clientY;
 };
 const down=(e:PointerEvent<HTMLDivElement>)=>{
  if(!loaded||e.button!==0&&e.button!==2)return;
  const next={id:e.pointerId,x:e.clientX,y:e.clientY};
  const d=drag.current;
  if(d){
   if(e.pointerType!=="touch"||d.id===next.id||d.second||!d.touch)return;
   d.second=next;
  }else{
   const target=(e.target as Element).closest(".cp-grip");
   const action=target?"wipe":working||!rendered||e.button===2||e.shiftKey||zoom>1&&!e.altKey?"pan":"turn";
   drag.current={...next,action,touch:e.pointerType==="touch"};
  }
  e.currentTarget.setPointerCapture(e.pointerId);
 };
 const release=(e:PointerEvent<HTMLDivElement>)=>{
  const d=drag.current;
  if(!d||e.pointerId!==d.id&&e.pointerId!==d.second?.id)return;
  if(!d.second)drag.current=null;
  else if(d.id===e.pointerId)drag.current={...d.second,action:"pan",touch:true};
  else{d.second=undefined;d.action="pan"}
 };
 const imageStyle={width:zoom*100+"%",height:zoom*100+"%",
  left:(.5-zoom*viewport.x)*100+"%",top:(.5-zoom*viewport.y)*100+"%"};
 const info=!loaded&&!error?"正在读取实拍原图":!ready&&!error?"正在准备三维标本":working?"正在核对原机位 "+Math.floor(progress*100)+"%":error;
 return <dialog className="cp-window" aria-label="鲤鱼实拍对照" ref={dialog}
  onCancel={e=>{e.preventDefault();e.stopPropagation();close()}}>
  <div className="cp-contents">
   <header className="cp-header">
    <div><h2>鲤鱼实拍对照</h2><i lang="la">Cyprinus carpio</i></div>
    <nav className="cp-switch" aria-label="选择实拍机位">{takes.map(t=><button type="button" key={t}
     aria-pressed={t===take} disabled={working} onClick={()=>change(t,kind)}>{plates[t].label}</button>)}</nav>
    <button className="cp-close" type="button" aria-label="返回实验台" onClick={close} title="返回实验台 (Esc)"><Icon name="close" size={19}/></button>
   </header>
   <div className="cp-controls">
    <div className="cp-switch" role="group" aria-label="三维标本">
     <button type="button" disabled={working} aria-pressed={kind==="native"} onClick={()=>change(take,"native")}>实验台模型</button>
     <button type="button" disabled={working} aria-pressed={kind==="legacy"} onClick={()=>change(take,"legacy")}
      title="用相同机位和光照查看首次贴合实拍的完整标本">初版模型</button>
     <button type="button" disabled={working||take==="heldOut"||take==="reverse"} aria-pressed={registered} onClick={()=>change(take,"registered")}
      title={take==="heldOut"?"这张照片没有用于制图":take==="reverse"?"反侧实拍仅用于完整模型的取色和拟合":"根据原片的外轮廓和纹理重建可见表面"}>按原片重建</button>
    </div>
    {kind==="native"&&<div className="cp-switch cp-fins" role="group" aria-label="选择标本姿态">
     <button type="button" aria-pressed={!folded} disabled={working} onClick={()=>change(take,"native",false)}
      title="胸鳍向外展开，体表主要取色于高清近照">展鳍标本</button>
     <button type="button" aria-pressed={folded===true} disabled={working} onClick={()=>change(take,"native",true)}
      title="胸鳍收在体侧，体表主要取色于全身侧照">收鳍标本</button>
     <button type="button" aria-pressed={folded==="arched"} disabled={working} onClick={()=>change(take,"native","arched")}
      title="尾部与躯干弯曲，配合反侧全身照观察">弯尾标本</button>
    </div>}
    <div className="cp-switch" role="group" aria-label="显示方式">
     {(Object.keys(formats) as Mode[]).map(k=><button type="button" key={k}
      aria-pressed={present===k} disabled={working||k!=="photo"&&!ready}
      onClick={()=>{if(k==="diff")void measure();else setMode(k)}}>{formats[k]}</button>)}
    </div>
   </div>
   <section className="cp-space" aria-label="原片与三维标本">
    <div ref={area} className="cp-frame" data-mode={present} data-zoom={zoom>1} data-loaded={loaded}
     style={{"--cp-ratio":width/height,"--cp-split":wipe+"%"} as CSSProperties}
     onPointerDown={down} onPointerMove={move} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}
     onContextMenu={e=>e.preventDefault()} onDoubleClick={fine}>
     <canvas ref={model} className="cp-volume" aria-label={title} aria-hidden={!rendered}/>
     <div className="cp-plate"><canvas ref={photo} style={imageStyle}
      aria-hidden={present==="render"} aria-label={present==="diff"?"像素差异":"鲤鱼实拍原图"}/></div>
     {loaded&&<>
      {(present==="photo"||present==="split"&&wipe>=14||present==="diff")&&<span className="cp-label">{present==="diff"?"原机位差异 ×5":"实拍原图"}</span>}
      {rendered&&(present==="render"||wipe<81)&&<span className="cp-label cp-right">{title}{kind==="native"?" · "+preparation:""}{turned?" · 已调整":""}</span>}
      {present==="split"&&<div className="cp-grip" role="slider" tabIndex={0}
       aria-label="对照分界" aria-valuemin={2} aria-valuemax={98} aria-valuenow={Math.round(wipe)}
       onKeyDown={e=>{
        if(["ArrowLeft","ArrowRight","End","Home"].includes(e.key)){
         e.preventDefault();split(v=>e.key==="Home"?2:e.key==="End"?98:Math.max(2,Math.min(98,v+(e.key==="ArrowLeft"?-2:2))));
        }
       }}><b>‹　›</b></div>}
     </>}
    </div>
   </section>
   <div>
    {info&&<div role="status" className="cp-notice">{info}
     {error&&!working&&<button type="button" onClick={()=>change(take,kind)}>重试</button>}
     {working&&<button type="button" onClick={()=>view.current?.cancel()}>取消</button>}
    </div>}
   <div className="cp-tools">
    <div className="cp-zoom">
     <button type="button" aria-label="缩小对照" onClick={()=>frame(p=>crop(p,0,0,1/1.55))} disabled={zoom<=1}><Icon name="minus" size={16}/></button>
     <output>{zoom.toFixed(2)}×</output>
     <button type="button" aria-label="放大对照" onClick={()=>frame(p=>crop(p,0,0,1.55))} disabled={zoom>=32}><Icon name="plus" size={16}/></button>
     <button type="button" onClick={fine} aria-label="回到原机位"><Icon name="reset" size={16}/>原位</button>
    </div>
    {present==="diff"?<p className="cp-key"><i/>实拍多出的轮廓 <i/>模型多出的轮廓 <span>黑色无差异，亮度表示通道最大差值</span></p>:
     <p className="cp-hint">{!rendered?"滚轮缩放，放大后拖动平移":zoom===1?"拖动旋转三维标本 · 滚轮缩放 · 双击复位":"拖动平移 · Alt 拖动旋转 · 双击复位"}</p>}
    {rendered&&<label>侧光<input type="range" aria-label="对照侧光" min="-1" max="1" step=".02" disabled={working}
      value={pose.light} onChange={e=>setPose({...pose,light:Number(e.currentTarget.value)})}/></label>}
    <button type="button" className="cp-measure" disabled={!ready||working} onClick={()=>void measure()}>
     {stats?"查看原位差异":"逐像素测量"}</button>
   </div>
   </div>
   {stats&&<Metrics stats={stats}/>}
   <footer className="cp-foot">
    <div>
     <p>{registered?"重建使用了这张原片。仅验证原机位的纹理回投，深度和遮挡处为推算。":
      (take==="heldOut"?"验证照只用于对齐机位，没有参与制图。":take==="reverse"?"反侧照片参与了体表拟合，无法确认与其他照片为同一尾鱼。":"这张照片参与了体表拟合。")+
      (kind==="legacy"?"初版保留原有鳍形、轮廓与纹理。":
       (folded==="arched"?(take==="reverse"?"":"弯尾姿态参考反侧全身照。"):folded?"收鳍姿态参考全身侧照。":"展鳍姿态参考高清近照。")+
       "对照以完整标本为准，内部结构为教学模拟。")}</p>
     {stats&&<p>按原始分辨率计算。标本取两边轮廓的并集，整幅含背景。结果仅适用于原机位与默认灯光。</p>}
    </div>
    <div className="cp-use">
      {kind==="native"&&<button type="button" className="cp-hold" disabled={working} onClick={()=>inspect(folded)}
       title={same?"返回实验台，在手中观察这尾鲤鱼":"在手中放入一尾完整标本，保留实验台上的原件和切口"}>
       <Icon name={same?"hand":"plus"} size={15}/>{same?"第一视角查看":"另取"+preparation+"鲤鱼"}
      </button>}
      <a href={source.link} target="_blank" rel="noopener noreferrer" title="查看公开实拍来源">
     {width} × {height} · Sam Stukel / USFWS ↗</a>
     </div>
   </footer>
  </div>
 </dialog>;
}
