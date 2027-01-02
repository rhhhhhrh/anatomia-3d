"use client";
import {useEffect,useRef,useState,type ReactNode} from "react";
import {labelFor,type Catalog} from "../catalog";
import {Icon,type Glyph} from "../Icon";
import {Thumb} from "../Panels";
import {SunIcon} from "../Lighting";
import {clampLamp,firstLamp,lampStops,type Lamp} from "./benchLight";
import {specimens,specimenFor} from "../dissection";
import type {BenchViewport,ViewEvents} from "./BenchViewport";
import {benchName,otherPlate,otherCanal} from "./bilateralCatalog";
import {assemblies,assemblyFor,currentCarp} from "./assemblyCatalog";
import {tools,type Focus,type Instrument} from "./labState";

export const eyeId="pig-eye";
export function displayName(db:Catalog,id:string){
 if(id===eyeId)return "猪眼";
 const group=assemblyFor(id);if(group)return group.title;
 const part=db.byId.get(id);
 return specimenFor(id)?.title??(part?labelFor(part):benchName(db,id));
}
export function Identity({id}:{id:string}){
 const group=assemblyFor(id);if(group)return <Thumb id={group.thumb}/>;
 return id===eyeId?<span className="pe-iris" aria-hidden="true"><i/></span>:<Thumb id={id===otherPlate?"fish-operculum":id===otherCanal?"fish-lateral":id} part/>;
}
const outlines:Record<Instrument,string>={
 observe:"M2 13Q12 0 22 13Q12 25 2 13ZM16 13a4 4 0 1 0-8 0 4 4 0 0 0 8 0",
 scalpel:"M3 21c1-4 3-6.5 6.3-9.6l2.7 2.8L7 19l-4 2Zm6.4-9.7L18 2.8a1.98 1.98 0 0 1 2.8 2.8L12 14.2M13 8l2.6 2.7m-4-1.3 2.6 2.7m-3.9-1.4 2.6 2.8",
 scissors:"M5.5 16a3 3 0 1 0 .01 6 3 3 0 0 0-.01-6Zm13 0a3 3 0 1 0 .01 6 3 3 0 0 0-.01-6ZM7.5 17l11-15c.3 3.4.3 5.1-2 7.6L14 12M16.5 17l-11-15c-.3 3.4-.3 5.1 2 7.6l2 2.2",
 forceps:"M3 17.5 17.7 2.9q1.1-1.1 2.5.3t.4 2.6L6.1 21M3 17.5l3.4-1.7 12-11.4-10.2 13.1L6.1 21M14 7l3.4 2.8",
 pin:"M12 21c-2.4-3.4-7-7.8-7-12a7 7 0 1 1 14 0c0 4.2-4.6 8.6-7 12ZM14.6 9a2.6 2.6 0 1 0-5.2 0 2.6 2.6 0 1 0 5.2 0"
};
export function ToolIcon({id,size=23}:{id:Instrument;size?:number}){
 return <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
  <path d={outlines[id]}/>
 </svg>;
}
export function ToolShelf({current,select,disabled,free,hint}:{current:Instrument;select:(t:Instrument)=>void;disabled:boolean;free?:boolean;hint:string}){
 return <div className="pe-dock">
  <div className="pe-shelf" role="toolbar" aria-label="实验器械">
   {(Object.keys(tools) as Instrument[]).map((t,i)=><button key={t} aria-label={tools[t]} aria-keyshortcuts={String(i+1)} title={tools[t]+" · "+(i+1)}
    aria-pressed={current===t} onClick={()=>select(t)} disabled={disabled}>
    <ToolIcon id={t}/><b>{tools[t]}</b><kbd aria-hidden="true">{i+1}</kbd>
   </button>)}
  </div>
  <div className="pe-hint"><strong>{free&&current==="scissors"?"平行取片":tools[current]}</strong><span>{hint}</span></div>
 </div>;
}
export function Chip({icon,children,onClick,disabled,active,title}:{icon?:Glyph;children:ReactNode;onClick:()=>void;disabled?:boolean;active?:boolean;title?:string}){
 return <button className="pe-chip" onClick={onClick} disabled={disabled} title={title} aria-pressed={active}>
  {icon&&<Icon name={icon} size={15}/>}{children}
 </button>;
}
type Viewport=Pick<BenchViewport<ViewEvents>,"light"|"zoom"|"view"|"backgroundControl">;
type CameraProps={
 controls:()=>Viewport|undefined|null;extra?:ReactNode;sight?:ReactNode;mode:Focus;choices:[Focus,string][];
 disabled:boolean;undo:()=>void;redo:()=>void;past:boolean;future:boolean;reset:()=>void;
};
export function CameraBar({controls,choices,mode,disabled,undo,redo,past,future,reset,extra,sight}:CameraProps){
 const [light,setLight]=useState(false),[depth,allowDepth]=useState(false);
 const [lamp,position]=useState(firstLamp),[level,setLevel]=useState(100),[blur,setBlur]=useState(100);
 const pop=useRef<HTMLDivElement>(null),toggle=useRef<HTMLButtonElement>(null);
 function illuminate(spot:Lamp,ev=level,defocus=blur){
  position(spot);setLevel(ev);setBlur(defocus);controls()?.light(ev/100,spot,defocus/100);
 }
 function slide(e:React.PointerEvent<HTMLDivElement>){
  const r=e.currentTarget.getBoundingClientRect();
  illuminate(clampLamp((e.clientX-r.left-r.width/2)*235/r.width,(r.height/2+r.top-e.clientY)*235/r.height));
 }
 useEffect(()=>{
  if(!light)return;
  const outside=(e:Event)=>{
   if(e.type==="focusin"&&!(e.target as Element).matches("button,input,canvas,textarea,select,a[href]"))return;
   if(!pop.current?.contains(e.target as Node)&&!toggle.current?.contains(e.target as Node))setLight(false);
  };
  const close=(e:KeyboardEvent)=>{
   if(e.key==="Escape"&&pop.current?.getClientRects().length){
    e.preventDefault();e.stopPropagation();setLight(false);toggle.current?.focus();
   }
  };
  document.addEventListener("pointerdown",outside,true);
  document.addEventListener("focusin",outside,true);
  document.addEventListener("keydown",close,true);
  return()=>{
   document.removeEventListener("pointerdown",outside,true);
   document.removeEventListener("focusin",outside,true);
   document.removeEventListener("keydown",close,true);
  };
 },[light]);
 return <div className="pe-camera">
   <div className="pe-tabs" role="group" aria-label="观察范围">
    {choices.map(([f,name])=><button key={f} aria-pressed={mode===f} disabled={disabled}
     onClick={()=>controls()?.view(f)}>{name}</button>)}
   </div>
   <div className="pe-optics">
    <button aria-label="缩小" title="缩小" disabled={disabled} onClick={()=>controls()?.zoom(1.22)}><Icon name="minus"/></button>
    <button aria-label="放大" title="放大" disabled={disabled} onClick={()=>controls()?.zoom(.82)}><Icon name="plus"/></button>
    <button ref={toggle} title="光线与镜头" aria-label="台灯亮度" aria-expanded={light} disabled={disabled}
     onClick={()=>{allowDepth(!!controls()?.backgroundControl);setLight(!light)}}><SunIcon/></button>
    <i/>
    <button aria-label="撤销" title="撤销 (Ctrl+Z)" disabled={!past||disabled} onClick={undo}><Icon name="undo"/></button>
    <button aria-label="重做" title="重做 (Ctrl+Shift+Z)" disabled={!future||disabled} onClick={redo}><Icon name="undo" style={{transform:"scaleX(-1)"}}/></button>
    <button aria-label="重新开始" title="重新开始" disabled={disabled} onClick={reset}><Icon name="reset"/></button>
    {extra}
    {light&&!disabled&&<div className="pe-light" ref={pop} role="group" aria-label="灯光设置">
     <div className="pe-light-head">
      <strong>{(depth||sight)&&mode==="hand"?"光线与镜头":"实验台灯光"}</strong>
      <button aria-label="恢复默认灯光" title="恢复默认灯光" onClick={()=>illuminate(firstLamp,100,100)}><Icon name="reset" size={16}/></button>
      <button aria-label="收起亮度" onClick={()=>{setLight(false);toggle.current?.focus()}}><Icon name="close" size={16}/></button>
     </div>
     <div className="pe-light-place">
      <div className="pe-light-pad" title="拖动光点调整台灯位置" role="group" aria-label="台灯位置"
        onPointerDown={e=>{if(!e.isPrimary||e.button!==0)return;e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);slide(e)}}
        onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))slide(e)}}>
       <i aria-hidden="true" style={{left:50+lamp.x/2.35+"%",top:50-lamp.y/2.35+"%"}}/>
       <input type="range" aria-label="灯位左右" min={-100} max={100} value={lamp.x}
        onChange={e=>illuminate(clampLamp(Number(e.target.value),lamp.y))}/>
       <input type="range" aria-label="灯位前后" min={-100} max={100} value={lamp.y}
        onChange={e=>illuminate(clampLamp(lamp.x,Number(e.target.value)))}/>
      </div>
      <div className="pe-light-presets">
       <span>拖动光点改变照射方向</span>
       {lampStops.map(p=><button key={p.label} aria-pressed={p.x===lamp.x&&p.y===lamp.y}
        onClick={()=>illuminate({x:p.x,y:p.y})}>{p.label}</button>)}
      </div>
     </div>
     <label><span>亮度</span>
      <input aria-label="台灯" type="range" min={55} max={135} value={level}
       onChange={e=>illuminate(lamp,Number(e.currentTarget.value))}/><output>{level}%</output>
     </label>
     {depth&&mode==="hand"&&<label title="只调整标本后方的实验台，标本始终清晰"><span>背景虚化</span>
       <input aria-label="背景虚化" type="range" min={0} max={140} step={5} value={blur}
        onChange={e=>illuminate(lamp,level,Number(e.currentTarget.value))}/><output>{blur}%</output>
     </label>}
     {mode==="hand"&&sight}
    </div>}
   </div>
  </div>
}
export function Loader({busy,error,retry}:{busy:string;error:boolean;retry:()=>void}){
 if(!busy&&!error)return null;
 return <div className="pe-load" role="status"><div>
  {error?<><Icon name="info"/>未能载入标本 <button onClick={retry}>重试</button></>:<><i/>{busy}</>}
 </div></div>;
}
export function Readout({message,engine}:{message:string;engine?:"cpu"|"gpu"}){
 return <div className="pe-bar">
  <span role="status"><i/>{message||"拖动空白处环视，滚轮或双指缩放"}</span>
  <small>{engine==="cpu"?"兼容渲染 · 简化材质":"虚拟标本 · 模拟切面"}</small>
 </div>;
}
export function ModalCard({title,close,children}:{title:string;close:()=>void;children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
   const d=ref.current!;d.showModal();return()=>d.close();
 },[]);
 return <dialog ref={ref} className="pe-modal" aria-label={title} onCancel={e=>{e.preventDefault();close()}}
  onClick={e=>{if(e.target===e.currentTarget)close()}}>
   <div>
    <div className="pe-modal-head"><h2>{title}</h2><button className="pe-flat" aria-label="关闭弹窗" onClick={close}><Icon name="close"/></button></div>
    {children}
   </div>
 </dialog>;
}
export function Picker({db,onChoose,close}:{db:Catalog;onChoose:(id:string,replace:boolean)=>void;close:()=>void}){
 const [tag,filter]=useState("all"),[replace,setReplace]=useState(false);
 const [assembled,sets]=useState(false);
 const [query,search]=useState("");
 const cards=[eyeId,...specimens.map(s=>s.id)];
 const group=(id:string)=>(assemblyFor(id)?.species??db.byId.get(id)?.species)==="human"?"human":"animal";
 const term=query.trim().toLowerCase();
 const chosen=(assembled?assemblies.map(g=>g.id):cards).filter(id=>{
  if(tag!=="all"&&tag!==group(id))return false;
  if(!term)return true;
  const set=assemblyFor(id,currentCarp),spec=specimenFor(id);
  return [displayName(db,id),db.byId.get(id)?.name,db.byId.get(id)?.en,spec?.material,spec?.alias,
     set?.scope,...(set?.parts.map(k=>benchName(db,k))??[])].some(v=>v?.toLowerCase().includes(term));
 });
 return <ModalCard title="标本库" close={close}>
  <div className="pe-pick-row">
   <div className="pe-tabs">
    <button aria-pressed={!assembled} onClick={()=>sets(false)}>切分标本 · {cards.length}</button>
    <button aria-pressed={assembled} onClick={()=>sets(true)}>组合标本 · {assemblies.length}</button>
   </div>
   <label><input type="checkbox" checked={replace} onChange={e=>setReplace(e.currentTarget.checked)}/>替换整盘</label>
  </div>
  <div className="pe-pick-row">
   <div className="pe-tabs">{[["all","全部"],["animal","动物"],["human","人体"]].map(([k,n])=>
    <button key={k} aria-pressed={tag===k} onClick={()=>filter(k)}>{n}</button>)}</div>
   <input className="pe-query" type="search" aria-label="查找标本" value={query} placeholder={assembled?"搜索名称或内部结构":"搜索标本或组织"} onChange={e=>search(e.currentTarget.value)}/>
  </div>
  <div className="pe-cards">{chosen.map(id=>{
   const name=displayName(db,id),set=assemblyFor(id,currentCarp);
   return <button key={id} onClick={()=>onChoose(id,replace)} aria-label={(replace?"换成":"添加")+name}>
    <Identity id={id}/><span><b>{name}</b><small>{set?set.parts.length+" 部位 · "+set.scope:id===eyeId?"眼球与附属组织":specimenFor(id)?.material}</small></span>
    <Icon name={replace?"reset":"plus"} size={16}/>
   </button>
  })}</div>
  {!chosen.length&&<div className="pe-no-match">此分类没有匹配的标本。<button className="pe-link" onClick={()=>{filter("all");search("")}}>清除筛选</button></div>}
  <p className="pe-foot">{assembled?"在模型或列表中选择部位，可单看、拆分或归位。标有「可切」的部位支持原位切分。":"可混放标本，也可切换到组合标本自行分离部位。各来源按展示尺寸摆放，同一标本的组织保持相对比例。"}</p>
 </ModalCard>;
}

export function useBenchKeys(active:boolean,change:(t:Instrument)=>void,undo:(redo:boolean)=>void,save?:(()=>void)|false,wide?:()=>void,hud?:()=>void){
 useEffect(()=>{
  if(!active)return;
  const key=(e:KeyboardEvent)=>{
   if(e.altKey||e.isComposing||e.defaultPrevented||e.repeat||
      (e.target as Element)?.closest("input,textarea,select,[contenteditable],.pe-modal"))return;
   if(e.ctrlKey||e.metaKey){
    const k=e.key.toLowerCase();
    if(k==="s"&&save){e.preventDefault();save()}
    if(k==="z"||k==="y"){e.preventDefault();undo(k==="y"||e.shiftKey)}
    return;
   }
   if(hud&&e.key.toLowerCase()==="h"){e.preventDefault();hud();return}
   if(wide&&e.key.toLowerCase()==="f"){e.preventDefault();wide();return}
   const tool=(Object.keys(tools) as Instrument[])[Number(e.key)-1];
   if(tool){e.preventDefault();change(tool)}
  };
  window.addEventListener("keydown",key);
  return()=>window.removeEventListener("keydown",key);
 },[active,change,undo,save,wide,hud]);
}
