"use client";
import {lazy,Suspense,useEffect,useEffectEvent,useRef,useState} from "react";
import {entryPose} from "./benchRoute";
import type {CarpPose} from "./assemblyCatalog";
import type {Take} from "./carpContour";
import "./carpCompare.css";
import type {Catalog} from "../catalog";
import {Icon} from "../Icon";
import {specimenFor} from "../dissection";
import type {FreeBenchStage,Snapshot} from "./FreeBenchStage";
import {bladeDefault,initialSlit,tools,type BladeMode,type Focus,type Instrument} from "./labState";
import {Chip,CameraBar,ToolShelf,Readout,Loader,Picker,Identity,displayName,useBenchKeys} from "./BenchUI";
import {assemblyFor,canSection} from "./assemblyCatalog";
import {PartPanel,itemName} from "./PartPanel";
import {BenchLibrary} from "./BenchLibrary";
import {followTab,type TabSession} from "./tabBench";
import {titleFor} from "./Tray";
import {forward,leanLimit,turnLimit} from "./HandLens";

const CarpComparison=lazy(()=>import("./CarpComparison"));

const hints={
 observe:"点样品查看组织，双击特写。拖动空白处环视，右键平移。",
 scalpel:"整块切分会把划线延伸到两侧边界。只想留一条缝时，请选「局部划开」。",
 scissors:"在样品上划线取一片，两侧组织保留。可调薄片厚度。",
 forceps:"按住样品挪动，拖到分样皿里，或在右侧选择摆放位置。",
 pin:"点选表面放置标记，名称可修改。切开后标记跟着对应的组织。"
};
type Props={db:Catalog;id:string;active:boolean;wide:boolean;frame?:(wide:boolean,held:boolean)=>void;initialHeld?:boolean;layers?:()=>void;onSample?:(id:string)=>void;practice?:boolean;inspect:(id:string)=>void};
const empty:Snapshot={pieces:[],marks:[],selected:0,undo:false,redo:false,cutCount:0};
function EditMark({mark,submit,erase}:{mark:Snapshot["marks"][number];submit:(v:string)=>void;erase:()=>void}){
 const [name,setName]=useState(mark.caption);
 return <form className="pe-rename" onSubmit={e=>{e.preventDefault();if(name.trim())submit(name.trim())}}>
  <input aria-label="标记名称" value={name} maxLength={32} onChange={e=>setName(e.target.value)}/>
  <button title="保存名称" aria-label="保存名称" disabled={!name.trim()}><Icon name="check" size={16}/></button>
  <button type="button" className="pe-warn" aria-label="删除标记" title="删除标记" onClick={erase}><Icon name="close" size={16}/></button>
 </form>
}
function Exercise({db,id,state}:{db:Catalog;id:string;state:Snapshot}){
 const group=assemblyFor(id),sample=specimenFor(id);
 const hint=group?group.scope:sample?.material;
 const split=group?state.pieces.some(p=>p.parts.length>0&&p.parts.length<group.parts.length):state.pieces.length>1&&state.cutCount>0;
 const marked=state.marks.length>0;
 const steps=[
  {done:split,name:group?"分离部位":"观察切面",detail:group?"在部位列表中选一项，点「单看部位」核对位置，再点「分离部位」。":"转动标本观察外形，再用「按轴切开」对照两侧纹理。"},
  {done:marked,name:"标记观察点",detail:"选择「标记」，点选一处结构，再把标记名称改成你的观察记录。"}
 ];
 return <section className="pe-exercise" aria-label="练习任务">
   <div><Icon name="book" size={15}/><b>{displayName(db,id)}</b><small>{steps.filter(s=>s.done).length} / 2</small></div>
   <p>{hint} · 独立练习盘，退出后清空</p>
   <ol>{steps.map((s,i)=><li key={s.name} data-done={s.done}>
    <span>{s.done?<Icon name="check" size={14}/>:i+1}</span>{s.name}
   </li>)}</ol>
   <p aria-live="polite">{steps.find(s=>!s.done)?.detail??(group?"对照分离前后的位置关系。可以用「重新组合同源部位」检查。":"转动两块标本，对照标记和切面的位置。")}</p>
 </section>
}
export function FreePanel({db,id,active,layers,inspect,initialHeld,wide,frame,onSample,practice=false}:Props){
 const entry=useRef(initialHeld);
 const host=useRef<HTMLDivElement>(null),view=useRef<FreeBenchStage|null>(null);
 const pieces=useRef<HTMLDivElement>(null);
 const [engine,engineIs]=useState<"gpu"|"cpu">(),[attempt,setAttempt]=useState(0);
 const [busy,working]=useState("正在布置实验台"),[error,setError]=useState(false);
 const [tool,setTool]=useState<Instrument>("observe"),[focus,setFocus]=useState<Focus>("desk");
 const [state,update]=useState(empty),[picker,setPicker]=useState(false);
 const [message,notice]=useState(""),[region,setRegion]=useState(""),[mark,setMark]=useState<number>();
 const sample=practice?specimenFor(id):undefined;
 const [axis,setAxis]=useState<"x"|"y"|"z">(sample?.axis??"y"),[depth,setDepth]=useState(sample?.at??50);
 const [magnification,magnify]=useState(1);
 const [gaze,angle]=useState(forward);
 const [bladeMode,selectMode]=useState<BladeMode>(bladeDefault),[draft,setDraft]=useState(false);
 const [slitDepth,setSlitDepth]=useState(initialSlit.depth),[slitSpan,setSlitSpan]=useState(initialSlit.spread);
 const local=bladeMode==="sample",slit=bladeMode==="slit";
 const [library,openLibrary]=useState(false);
 const [survey,compare]=useState<Take|undefined>(()=>{
  if(practice||id!=="fish"||typeof location==="undefined")return;
  const take=new URLSearchParams(location.search).get("carpPhoto");
  return take==="broadside"||take==="detail"||take==="reverse"||take==="heldOut"?take:undefined;
 });
 const [session,setSession]=useState<TabSession>();
 const [sameScale,lockScale]=useState(true);
 const [tension,showTension]=useState<number>();
 const [reviewing,inReview]=useState(false),[spread,spreadTo]=useState(90);
 const [rolling,setRolling]=useState(false),[pulling,setPulling]=useState(false);
 const [reach,setReach]=useState(25),[span,setSpan]=useState(100);
 const [tilt,setTilt]=useState(0),[width,setWidth]=useState(17);
 const [normalList,showNormal]=useState(true),[focusList,showWide]=useState(false);
 const [clearView,clearHUD]=useState(false);
 const clean=clearView&&wide&&active&&!error&&!draft&&!picker&&!library;
 const list=wide?focusList&&!clean:normalList,setList=wide?showWide:showNormal;
 const [showLabels,labels]=useState(true);
 function toggle(){
  clearHUD(false);
  if(!wide)showWide(false);
  frame?.(!wide,focus==="hand");
 }
 const row=state.pieces.find(p=>p.uid===state.selected);
 const current=row?.id??id,assembly=assemblyFor(current,row?.carp);
 useEffect(()=>{if(active)onSample?.(current)},[active,current,onSample]);
 const isolated=row?.parts.length===1?row.parts[0]:undefined;
 const whole=specimenFor(isolated??current);
 const specimenPose=row?.arched?"arched":!!row?.folded;
 const intact=row?.carp===4&&!row.cut&&row.parts.length===assembly?.parts.length&&!state.solo;
 useEffect(()=>{
  if(!active||practice||!row||row.id!=="fish")return;
  const url=new URL(location.href);
  if(url.searchParams.get("bench")!=="fish")return;
  if(specimenPose)url.searchParams.set("carpPose",specimenPose==="arched"?"arched":"folded");
  else url.searchParams.delete("carpPose");
  if(url.href!==location.href)history.replaceState(history.state,"",url);
 },[active,practice,row,specimenPose]);
 const caption=(p:Snapshot["pieces"][number])=>p.parts.length===1?itemName(db,p.parts[0]):displayName(db,p.id);
 const mounted=!!row&&row.parts.length>1&&row.parts.some(k=>canSection(k,row.carp));
 const member=mounted&&state.part&&canSection(state.part,row?.carp)?state.part:undefined;
 const partsOnly=!!assembly&&!row?.cuttable&&!mounted;
 const disabled=!!busy||error||!engine||!row;
 const choose=(next:Instrument)=>{
  if(disabled)return;
  view.current?.setTool(next);setTool(next);selectMode(bladeDefault);
  if(next==="pin"){labels(true);clearHUD(false)}
  notice(focus==="hand"&&next==="observe"?"拖动翻面 · 双击看局部 · 右键平移":focus==="hand"&&next==="forceps"?pulling?"拖动柔软部位，松开恢复原形":"拖动翻转标本，点托盘或分样皿放下":next==="scalpel"?partsOnly?"该标本仅支持观察和标记":"沿表面划出切口 · 两端仍相连":mounted&&next==="scissors"?"原位取片 · 只处理命中的一个部位":next==="forceps"&&rolling?"拖动单块样品翻转，按住 Shift 临时切换为移动":hints[next]);
 };
 function mode(next:BladeMode){
  if(disabled||tool!=="scalpel")return;
  view.current?.setBladeMode(next);selectMode(next);
 }
 function pull(active:boolean){
  if(disabled)return;
  setPulling(active);view.current?.setPull(active);
 }
 function roll(active:boolean){
  if(disabled)return;
  setRolling(active);view.current?.setTurnMode(active);
 }
 const sampling=tool==="scalpel"&&local&&(!partsOnly||draft);
 const notching=tool==="scalpel"&&slit&&!partsOnly;
 const sampleHint=mounted&&!draft?"点选或圈住要取下的组织。只对圈内选中的部位生效。":draft?"拖动旋转，虚线表示模拟底面。调整深度后取出。":"点在样品上，或圈选一个区域。调整深度后取出。";
 const onView=useEffectEvent((view:Focus)=>{
  setFocus(view);
  if(active&&!busy&&!!initialHeld!==(view==="hand"))frame?.(wide,view==="hand");
 });
 const onTool=useEffectEvent((next:Instrument)=>choose(next));
 useEffect(()=>{
  let closed=false;
  const fail=()=>{if(!closed)setError(true)};
  import("./FreeBenchStage").then(({FreeBenchStage})=>{
   if(closed||!host.current)return;
   const follow=practice?undefined:followTab();
   const lab=new FreeBenchStage(host.current,{
    ready:engineIs,fail,tool:k=>onTool(k),notice,view:v=>onView(v),
    draft:setDraft,reviewing:inReview,stretch:showTension,magnify,gaze:angle,working,identify:(s,k)=>{setRegion(s);setMark(k)},
    update:info=>{
     if(closed)return;
     update(info);
     const status=view.current&&follow?.observe(view.current.tray.state);
     if(status)queueMicrotask(()=>{
      if(!closed)notice(status==="available"?"本标签页有暂存，可在「存档」中恢复或替换。":
       status==="changed"?"暂存已变化，已暂停自动更新。请在「存档」中核对。":"暂存失败，已暂停自动更新。可在「存档」中导出文件。");
     });
    }
   },db);
   view.current=lab;setSession(follow);magnify(1);angle(forward);lockScale(true);setPulling(false);inReview(false);showTension(undefined);
   const pose=!practice&&id==="fish"?entryPose(new URLSearchParams(location.search)):false;
   void lab.load(id,false,entry.current,pose);
  }).catch(fail);
  return()=>{closed=true;view.current?.dispose();view.current=null};
 },[db,id,attempt,practice]);
 useEffect(()=>{
  const pause=()=>view.current?.pauseGesture();
  if(!active){pause();return}
  window.addEventListener("blur",pause);
  return()=>window.removeEventListener("blur",pause);
 },[active]);
 useEffect(()=>{if(active)view.current?.refreshMarks()},[active,state,showLabels,list]);
 useEffect(()=>{
  const scroll=pieces.current;
  const target=scroll?.querySelector<HTMLElement>('[aria-pressed="true"]');
  if(!scroll||!target||!active||!list)return;
  const reveal=()=>{
   const area=scroll.getBoundingClientRect(),next=target.getBoundingClientRect();
   if(next.right>area.right)scroll.scrollLeft+=next.right-area.right;
   else if(next.left<area.left)scroll.scrollLeft+=next.left-area.left;
   if(next.bottom>area.bottom)scroll.scrollTop+=next.bottom-area.bottom;
   else if(next.top<area.top)scroll.scrollTop+=next.top-area.top;
  };
  reveal();
  const watch=new ResizeObserver(reveal);watch.observe(scroll);
  return()=>watch.disconnect();
 },[active,list,state.selected,state.pieces.length]);
 const rewind=(redo=false)=>view.current?.undo(redo);
 const archive=()=>{view.current?.pauseGesture();openLibrary(true)};
 const restoreBars=()=>{clearHUD(false);view.current?.pauseGesture()};
 const hideBars=()=>{
  if(clean){restoreBars();return}
  if(!wide||disabled||draft)return;
  view.current?.pauseGesture();clearHUD(true);
  host.current?.querySelector("canvas")?.focus({preventScroll:true});
 };
 useBenchKeys(active&&!disabled&&!picker&&!library&&!survey,choose,rewind,practice?()=>notice("这是独立练习盘，切回自主实验即可使用原桌面和实验存档。"):!draft&&archive,!practice&&!draft?toggle:undefined,wide&&!draft?hideBars:undefined);
 useEffect(()=>{
  if(!active||picker||library||survey)return;
  const reveal=(event:KeyboardEvent)=>{
   if(event.key!=="Escape"||event.isComposing||event.defaultPrevented)return;
   if(!clean&&!view.current?.cancelStroke())return;
   event.preventDefault();event.stopPropagation();
   if(clean){view.current?.pauseGesture();clearHUD(false)}
  };
  window.addEventListener("keydown",reveal,true);
  return()=>window.removeEventListener("keydown",reveal,true);
 },[active,clean,library,picker,survey]);
 const retry=()=>{
  clearHUD(false);setError(false);working("正在准备实验台");update(empty);setMark(undefined);setRegion("");
  engineIs(undefined);setTool("observe");setTilt(0);setWidth(17);setDraft(false);selectMode(bladeDefault);setSlitDepth(initialSlit.depth);setSlitSpan(initialSlit.spread);setReach(25);setSpan(100);setRolling(false);setAttempt(n=>n+1);
 };
 const position=state.marks.find(m=>m.uid===mark);
 const blade=tool==="scalpel"||tool==="scissors";
 const pair=state.pieces.length>1;
 function add(next:string,replace:boolean,folded:CarpPose=false){
  setPicker(false);choose("observe");
  void view.current?.load(next,replace,false,folded);
 }
 return <div className="pe-layout" data-panel={list} data-clean={clean} hidden={!active}>
  <section className="pe-stage" aria-label={practice?"实验练习区":"自由操作区"}>
   <CameraBar key={id+attempt} controls={()=>view.current}
     sight={<>
       <div className="pe-gaze">
        <strong>观察角度</strong><span>Shift + 拖动</span>
        <button type="button" aria-label="回到正视" disabled={!gaze.side&&!gaze.lift} onClick={()=>view.current?.look(forward)}>回正</button>
       </div>
       <label><span>左右</span>
        <input type="range" min={-turnLimit} max={turnLimit} aria-label="观察位置左右" value={gaze.side}
          onChange={e=>view.current?.look({...gaze,side:Number(e.currentTarget.value)})}/>
        <output>{gaze.side===0?"0":(gaze.side<0?"左":"右")+Math.abs(gaze.side)}°</output>
       </label>
       <label><span>高低</span>
        <input type="range" min={-leanLimit} max={leanLimit} aria-label="观察位置高低" value={gaze.lift}
          onChange={e=>view.current?.look({...gaze,lift:Number(e.currentTarget.value)})}/>
        <output>{gaze.lift===0?"0":(gaze.lift<0?"低":"高")+Math.abs(gaze.lift)}°</output>
       </label>
     </>}
     extra={<>
      {!practice&&current==="fish"&&<button type="button" className="pe-compare" disabled={disabled||draft}
       title="对照公开实拍与实验台标本" aria-label="实拍对照" aria-haspopup="dialog"
       onClick={()=>{view.current?.pauseGesture();compare(row?.arched?"reverse":(row?.carp===3||row?.carp===4)&&!row.folded?"detail":"broadside")}}>
       <svg width="17" height="17" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8 5H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h4m8 0h4a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-4M12 2v20M2 15l4-4 2 2m8 0 2-1 4 4"/>
       </svg><span>实拍对照</span>
      </button>}
      {focus==="hand"&&<button className="pe-proportion" aria-label="同源等比" aria-pressed={sameScale}
       title={sameScale?"同源等比，切分前后保持手与样品的相对大小。点击改为适应手掌":"适应手掌，单独放大每件样品。点击恢复同源等比"}
       disabled={draft||disabled||reviewing} onClick={()=>{if(view.current?.setHandScale(!sameScale))lockScale(!sameScale)}}>
       <svg width="18" height="18" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <g transform="rotate(-40 12 12)"><rect x="2" y="7" width="20" height="10" rx="1.7"/>
         <path d="M6 7v4m4-4v2m4-2v4m4-4v2"/></g>
       </svg><span>{sameScale?"同源等比":"适应手掌"}</span></button>}
      {wide&&<button className="pe-hide-bars" type="button" disabled={disabled||draft} aria-label="隐藏操作栏" aria-keyshortcuts="H"
        title="隐藏操作栏 (H)，再按 H 或 Esc 恢复" onClick={hideBars}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true" strokeLinecap="round" strokeLinejoin="round">
         <path d="M8 3H4a1 1 0 0 0-1 1v4m13-5h4a1 1 0 0 1 1 1v4M3 16v4a1 1 0 0 0 1 1h4m13-5v4a1 1 0 0 1-1 1h-4"/>
         <circle cx="12" cy="12" r="3.3"/>
        </svg><span>清屏</span></button>}
      {!practice&&<button className="pe-theatre" aria-keyshortcuts="F" aria-label={wide?"退出沉浸":"沉浸模式"}
      title={wide?"退出沉浸 (Esc)":"沉浸模式 (F)"} aria-pressed={wide} disabled={draft} onClick={toggle}>
       <Icon name={wide?"close":"expand"} size={16}/><span>{wide?"退出沉浸":"沉浸"}</span></button>}</>}
     choices={[["desk","全台"],["group","全部样品"],["specimen","选中特写"],["hand","第一视角"]]}
     mode={focus} disabled={disabled} past={state.undo} future={state.redo}
     undo={()=>rewind()} redo={()=>rewind(true)} reset={()=>add(id,true,id==="fish"&&row?.arched?"arched":id==="fish"&&!!row?.folded)}/>
   <div className="pe-scene" data-review={reviewing} data-view={focus} data-working-tool={tool!=="observe"&&tool!=="pin"}>
    <div className="pe-host" ref={host}/>
    {clean&&<button className="pe-show-bars" type="button" title="显示操作栏 (H / Esc)" aria-label="显示操作栏"
       aria-keyshortcuts="H Escape" onClick={restoreBars}>
      <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round">
       <rect x="2.7" y="4" width="18.6" height="16" rx="3"/><path d="M3 14h18M7 17h2m2 0h2m2 0h2"/>
      </svg><span>显示操作栏</span>
    </button>}
    {focus==="hand"&&(magnification!==1||gaze.side!==0||gaze.lift!==0)&&<button className="pe-reframe" type="button" disabled={disabled}
      aria-label="复位镜头" title="复位镜头" onClick={()=>view.current?.resetMagnification()}>
      <Icon name="reset" size={14}/>{magnification===1?"回正":Number(magnification.toFixed(2))+"×"}</button>}
    <span className="pe-contact" aria-hidden="true" hidden/>
    {wide&&row&&<div className="pe-caption">
     <i>{row.title}</i><span>{reviewing?"切口回看":caption(row)}{!reviewing&&state.solo&&state.part?" / "+itemName(db,state.part):""}</span>
     <small>{engine==="cpu"?"兼容渲染":"虚拟标本"}</small>
    </div>}
    <svg className="pe-path" aria-hidden="true">
     <line data-pe-stroke="1"/><path data-pe-trail="1" strokeWidth="2" strokeLinecap="round"/><path data-pe-walls="1"/><path data-pe-rim="1"/>
    </svg>
    {!disabled&&!draft&&!reviewing&&state.canStretch&&(tension!==undefined?<div className="pe-blade pe-rejoin pe-tension" role="group" aria-label="原位查看切口">
     <label>撑开<input aria-label="撑开幅度" type="range" min="0" max="100" value={tension}
      onChange={e=>view.current?.stretchTo(Number(e.currentTarget.value))}/><output>{tension}%</output></label>
     <button className="pe-flat" onClick={()=>view.current?.releaseStretch(true)}>松开切口</button>
    </div>:<button className="pe-pair pe-spread" aria-label="撑开切口" title="拉开上一次划开的切缘，标本保持相连"
      onClick={()=>{choose("observe");view.current?.startStretch(75)}}>
     <svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2Q5 12 12 22Q19 12 12 2ZM6 12H1m3-3-3 3 3 3m14-3h5m-3-3 3 3-3 3"/></svg>撑开切口</button>)}
    {focus==="hand"&&!disabled&&!draft&&tension===undefined&&state.paired&&(reviewing?<div className="pe-blade pe-rejoin" role="group" aria-label="回看切面">
     <label>开合<input aria-label="切口开合度" type="range" min="0" max="100" value={spread} onChange={e=>{
      const v=Number(e.currentTarget.value);spreadTo(v);view.current?.openTo(v)
     }}/><output>{spread}%</output></label>
     <button className="pe-flat" aria-label="退出回看" title="退出回看" onClick={()=>view.current?.endReview()}><Icon name="close" size={16}/></button>
    </div>:<button className="pe-pair" aria-label="切口开合" title="在手中对齐两侧，查看切口开合" onClick={()=>{
      choose("observe");spreadTo(90);view.current?.startReview(90)
    }}><svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.65">
      <path d="M9 3a9 9 0 0 0 0 18zm6 0a9 9 0 0 1 0 18z"/></svg>切口开合</button>)}
    {tool==="forceps"&&focus==="hand"&&!disabled&&<div className="pe-blade" role="group" aria-label="手持镊子模式">
     <div className="pe-tabs">
      <button aria-pressed={!pulling} onClick={()=>pull(false)}>自由翻转</button>
      <button aria-pressed={pulling} onClick={()=>pull(true)}>提拉组织</button>
     </div>
    </div>}
    {tool==="forceps"&&focus!=="hand"&&!disabled&&<div className="pe-blade" role="group" aria-label="镊子模式">
     <div className="pe-tabs">
      <button aria-pressed={!rolling} onClick={()=>roll(false)}>移动样品</button>
      <button aria-pressed={rolling} onClick={()=>roll(true)}>自由翻转</button>
     </div>
    </div>}
    {tool==="scalpel"&&!disabled&&(!partsOnly||draft)&&<div className="pe-blade" role="group" aria-label="手术刀模式">
      {!draft?<div className="pe-cut-picker">
       <div className="pe-tabs">
        <button aria-pressed={slit} title="沿直线或曲线划开局部，保留周围组织" onClick={()=>mode("slit")}>局部划开</button>
        <button aria-pressed={!local&&!slit} title="沿划线贯穿整个部位，分成两块" onClick={()=>mode("split")}>整块切分</button>
        <button aria-pressed={local} title="先预览范围，点取出后才分离" onClick={()=>mode("sample")}>局部取块</button>
       </div>
       {notching&&<div className="pe-slit-range">
        <label title="相对选中部位的纵深">深度<input type="range" min={2} max={100} aria-label="切缝深度" value={slitDepth} onChange={e=>{
         const v=Number(e.currentTarget.value);setSlitDepth(v);view.current?.setIncision(v,slitSpan)
        }}/><output>{slitDepth}%</output></label>
        <label title="相对划线长度的开度上限">开度<input type="range" min={3} max={24} aria-label="切缝开度" value={slitSpan} onChange={e=>{
         const v=Number(e.currentTarget.value);setSlitSpan(v);view.current?.setIncision(slitDepth,v)
        }}/><output>{slitSpan}%</output></label>
       </div>}
      </div>:<>
       <div className="pe-size-controls">
       <label>大小<input type="range" min={25} max={160} step={5} aria-label="取块大小" value={span} onChange={e=>{
        const v=Number(e.currentTarget.value);setSpan(v);view.current?.setSpan(v)
       }}/><output>{span}%</output></label>
       <label>深度<input type="range" min={2} max={100} aria-label="取块深度" value={reach} onChange={e=>{
        const v=Number(e.currentTarget.value);setReach(v);view.current?.setDepth(v)
       }}/><output>{reach}%</output></label>
       </div>
       <button className="pe-accent" onClick={()=>void view.current?.sample()}>取出</button>
       <button className="pe-flat" aria-label="取消圈选" title="取消圈选" onClick={()=>view.current?.cancelSample()}><Icon name="close" size={16}/></button>
      </>}
    </div>}
    {showLabels&&state.pieces.map(p=><button key={p.uid} data-pe-piece={p.uid} className="pe-key"
      aria-label={"选择样品 "+p.title} disabled={disabled} onClick={()=>view.current?.select(p.uid)}>{p.title}</button>)}
    {showLabels&&state.marks.map((m,i)=><button key={m.uid} className="pe-note" data-pe-note={m.uid} title={m.caption}
      aria-label={"查看标记 "+m.caption} onClick={()=>{view.current?.pinpoint(m.uid);setList(true)}}>{i+1}</button>)}
    <button className="pe-handle" aria-label={list?"收起样品面板":"展开样品面板"} aria-expanded={list} onClick={()=>setList(!list)}>
     <Icon name={list?"right":"left"} size={16}/></button>
    <Loader busy={busy} error={error} retry={retry}/>
    {busy.startsWith("正在恢复")&&<button className="pe-cancel-job" onClick={()=>view.current?.cancelLoad()}>取消恢复</button>}
    {busy.includes("切缝")&&<button className="pe-cancel-job" onClick={()=>view.current?.cancelSample()}>取消切缝</button>}
    {busy&&(busy.includes("取样")||busy.includes("凹口"))&&<button className="pe-cancel-job" onClick={()=>view.current?.cancelSample()}>取消取样</button>}
   </div>
   <Readout key={clean?message:"bars"} message={message} engine={engine}/>
   <ToolShelf current={tool} select={choose} disabled={disabled} free hint={tension!==undefined?"滑动调节切缘间距，拖动翻面或缩放。松开后回到原切缝。":reviewing?"滑动开合，展开后可分别拖动两侧翻面，点选查看组织。":focus==="hand"&&tool==="forceps"&&pulling?state.canStretch?"拖动切口一边可牵开组织，松开回弹。也可用「撑开切口」固定开度。":"按住柔软部位向旁边轻拖，松开回弹。形变是视觉模拟，存档保留原形。":focus==="hand"&&(tool==="observe"||tool==="forceps")?"拖动翻面，Shift + 拖动换视角。滚轮或双指缩放，右键平移。双击近看或还原。":notching?"沿表面划直线或曲线，松开保留切缝。按 Esc 取消，遇到空隙或其他部位会停下。":sampling?sampleHint:mounted&&blade?"划过一个可切部位，切下的组织会放到托盘。只切分第一个碰到的部位。":partsOnly&&blade?"先分离要观察的部位，支持切分的独立组织可继续操作。":tool==="forceps"&&rolling?"拖动选中的组织翻转。按住 Shift 可临时移动。":hints[tool]}/>
  </section>
  <aside className="pe-panel" aria-label="样品与标记" hidden={!list}>
   <div className="pe-panel-head pe-inventory-head">
    <div><h2>{practice?"引导学习":"桌上样品"}</h2><small>{state.pieces.length} 件 · 切割 {state.cutCount} 次</small></div>
    {!practice&&<><button className="pe-flat pe-store" title="实验存档 (Ctrl+S)" aria-label="实验存档" aria-keyshortcuts="Control+s Meta+s" onClick={archive} disabled={disabled||draft}>
     <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round"><path d="M2.5 4h19v5h-19zM4.5 9v11h15V9M9 13h6"/></svg>存档</button>
    <button className="pe-accent" disabled={disabled} onClick={()=>setPicker(true)}><Icon name="plus" size={16}/>添加标本</button></>}
   </div>
   <div className="pe-scroll">
   {practice&&<Exercise db={db} id={id} state={state}/>}
   <div ref={pieces} className="pe-piece-list" aria-label="样品列表">
    {state.pieces.map(p=><button key={p.uid} disabled={disabled} aria-pressed={state.selected===p.uid}
      aria-label={p.title+" "+caption(p)} onClick={()=>view.current?.select(p.uid)}>
     <span className="pe-letter">{p.title}</span>
     <Identity id={p.parts.length===1?p.parts[0]:p.id}/>
     <span><b>{caption(p)}</b><small>{p.uid===state.selected&&focus==="hand"?"手中":p.dish?p.dish+" 号皿":"托盘"}{p.carp===3||p.carp===4?(p.arched?" · 弯尾":p.folded?" · 收鳍":" · 展鳍"):""} · {p.parts.length>1?p.parts.length+" 个部位"+(p.slit?" · 有切口":p.cut?" · 已切分":""):p.slit?"有切口":p.cut?"已切分":p.parts.length?"已分离":"完整"}</small></span>
     {state.selected===p.uid&&<Icon name="check" size={16}/>}
    </button>)}
   </div>
   {sampling&&<div className="pe-group pe-sampling">
     <div className="pe-group-title"><b>{mounted&&draft&&member?"原位取块 · "+itemName(db,member):"局部取块"}</b><small>{draft?"预览中":"点选或画圈"}</small></div>
     <p>{draft?"可以转动视角检查范围。虚线是预计底面，深度按落点到所选部位背面最远处的跨度计算。":"点一下选小块，画圈选大块，划短线选长条。预览轮廓会按最外圈近似，最多八条边。"}</p>
     <p>{mounted?"保留其余部位，取下的组织放到托盘上。":"取出的组织自动翻面。原处保留凹口，两块都能继续切。"}</p>
    </div>}
    <fieldset disabled={disabled||draft||reviewing}>
    {!!state.siblingCount&&state.siblingCount>1&&<button className="pe-chip pe-wide pe-compare"
      aria-pressed={focus==="related"} onClick={()=>view.current?.view("related")}>
      <Icon name="eye" size={15}/>对照切面 · 同源 {state.siblingCount} 件</button>}
    {assembly&&row&&<PartPanel key={row.uid} db={db} item={row} state={state} lab={()=>view.current} add={practice?undefined:(name,pose)=>add(name,false,pose)}/>}
    {partsOnly&&blade&&<p className="pe-scope">当前样品支持翻转和标记，暂时不能切分。</p>}
    {notching&&<p className="pe-scope">可划直线或曲线，松开确认，按 Esc 取消。红色虚线表示当前路径无法生成切口。深度相对于部位的纵深，开度相对于划线长度。遇到已有标记会取消本次划动。</p>}
    {mounted&&!sampling&&!notching&&blade&&<p className="pe-scope">原位操作只切分最先碰到的部位。下方结构保留，分离的样品自动放入托盘。</p>}
    <section className="pe-group">
     <div className="pe-group-title"><b>{region||"操作样品"}</b>
       {pair&&<button className="pe-link pe-warn" onClick={()=>view.current?.remove()}>移走 {row?.title}</button>}
     </div>
     <div className="pe-duo">
      <Chip icon="rotate" onClick={()=>view.current?.turn(false,Math.PI/6)}>左转 30°</Chip>
      <Chip icon="rotate" onClick={()=>view.current?.turn(false,-Math.PI/6)}>右转 30°</Chip>
      <Chip onClick={()=>view.current?.turn(true,Math.PI/2)}>立起 90°</Chip>
      <Chip onClick={()=>view.current?.turn(true,Math.PI)}>翻面 180°</Chip>
     </div>
     <div className="pe-trio pe-dishes">{([0,1,2] as const).map(n=><Chip key={n} active={n===row?.dish}
       onClick={()=>view.current?.sendTo(n)}>{n===0?"托盘":n+" 号皿"}</Chip>)}</div>
    </section>
    {tool==="pin"||position||state.marks.length>0?<section className="pe-group">
     <div className="pe-group-title"><b>组织标记 · {state.marks.length}</b>
       <button className="pe-link" onClick={()=>labels(!showLabels)}>{showLabels?"隐藏标记":"显示标记"}</button>
       {!!state.marks.length&&<button className="pe-link pe-warn" onClick={()=>view.current?.erase()}>清空</button>}
     </div>
     {!state.marks.length&&<p>选择「标记」，点击组织或断面即可命名。</p>}
     <div className="pe-list">{state.marks.map((m,i)=>
      <button key={m.uid} aria-pressed={mark===m.uid} onClick={()=>view.current?.pinpoint(m.uid)}>
       <i>{i+1}</i><span>{m.caption}</span><small>样品 {titleFor(m.body)}</small></button>)}</div>
     {position&&<EditMark key={position.uid} mark={position} submit={s=>view.current?.rename(position.uid,s)} erase={()=>view.current?.erase(position.uid)}/>}
    </section>:null}
    {!sampling&&!notching&&!partsOnly&&(blade||!mounted||member)&&<section className="pe-group">
     <div className="pe-group-title"><b>{blade?tools[tool]:"设置切面"}</b><small>{blade?"可直接在画面划线":"按轴切分"}</small></div>
     {blade&&<label className="pe-range"><span>划线倾角</span>
       <input type="range" min="-65" max="65" step="5" value={tilt} onChange={e=>{
        const v=Number(e.currentTarget.value);setTilt(v);view.current?.setAngle(v)
       }}/><output>{tilt}°</output></label>}
     {tool==="scissors"&&<label className="pe-range"><span>取片厚度</span>
       <input type="range" min="5" max="40" step="1" value={width} onChange={e=>{
        const v=Number(e.currentTarget.value);setWidth(v);view.current?.setWidth(v)
       }}/><output>{width}%</output></label>}
     {(!mounted||member)&&<><div className="pe-trio" role="group" aria-label="标本本地轴向">
       {(["x","y","z"] as const).map(d=><Chip key={d} active={axis===d} onClick={()=>setAxis(d)}>{d.toUpperCase()} 轴</Chip>)}
     </div>
     <label className="pe-range"><span>切面位置</span>
       <input type="range" min="2" max="98" value={depth} onChange={e=>setDepth(Number(e.currentTarget.value))}/><output>{depth}%</output>
     </label>
     {state.alternate&&axis==="y"&&depth===50&&tool!=="scissors"&&<p className="pe-scope">
      此处为组织间隙。<button className="pe-link" onClick={()=>{setAxis(state.alternate!.axis);setDepth(state.alternate!.percent)}}>
       改用 {state.alternate.axis.toUpperCase()} 轴 {state.alternate.percent}%</button>
     </p>}
     <button className="pe-accent pe-wide" onClick={()=>view.current?.straight(axis,depth,tool==="scissors")}>
       <Icon name="cut" size={16}/>{tool==="scissors"?"按轴取薄片":"按轴切开"} {member?itemName(db,member):row?.title}</button>
     <p>轴向跟随样品。位置和厚度按所选部位在该方向的跨度计算。</p></>}
    </section>}
    <section className="pe-group pe-guide">
     {whole&&!partsOnly?<><h3>{displayName(db,whole.id)}</h3><p>{whole.note}</p>
      <button className="pe-link" onClick={()=>inspect(whole.id)}>打开单标本精察<Icon name="right" size={14}/></button></>:
      assembly?<><h3>{assembly.scope}</h3><p>{assembly.species==="rat"?"大鼠来自骨骼扫描，按区域分离。扫描边界包含开口，不能据此填充内部。":assembly.species==="human"?"同一只手的骨骼保持原有比例。完整部位可重新组合。":"组合按教学模型已有的边界分离，单个部位可能包含多个相连或成对的结构。"}</p></>:
      current==="pig-eye"&&layers&&<><h3>猪眼分层观察</h3><p>想把晶状体和玻璃体分别移进皿中，可以切换到分层模式。当前桌面会保留。</p>
      <button className="pe-link" onClick={layers}>进入分层操作<Icon name="right" size={14}/></button></>}
    </section>
   </fieldset></div>
  </aside>
  {library&&session&&<BenchLibrary db={db} session={session} close={()=>openLibrary(false)}
    initial={displayName(db,current)+" · "+state.pieces.length+" 件样品"}
    save={name=>view.current!.save(name)} open={(file,copy)=>{
     const lab=view.current;
     if(!lab)return;
     openLibrary(false);choose("observe");labels(true);setList(true);
     if(!copy){void lab.recover(file);return}
     void session.recover(copy,()=>lab.recover(file)).then(status=>{
      if(status&&view.current===lab)notice("已恢复实验，但暂存已变化或不可用，自动更新已暂停。");
     });
    }}/>}
  {active&&!practice&&!disabled&&current==="fish"&&survey&&<Suspense fallback={<p role="status" className="pe-note">正在打开实拍对照</p>}>
   <CarpComparison db={db} first={survey} startFolded={specimenPose} intact={intact} close={()=>compare(undefined)}
    inspect={pose=>{
     compare(undefined);choose("observe");
     if(intact&&pose===specimenPose)view.current?.view("hand");
     else void view.current?.load("fish",false,true,pose);
    }}/>
  </Suspense>}
  {picker&&<Picker db={db} close={()=>setPicker(false)} onChoose={add}/>}
 </div>;
}
