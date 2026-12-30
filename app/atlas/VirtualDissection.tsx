import {useEffect,useRef,useState,type PointerEvent,type ReactNode} from "react";
import type {Catalog,PlaneAxis} from "./catalog";
import {Icon} from "./Icon";
import {Thumb,Tool} from "./Panels";
import {Lighting,SunIcon} from "./Lighting";
import {mode,setMode,type Look} from "./appearance";
import {alignedCut,initialCut,branchSource,planeLabels,specimens,type Specimen,type Viewing,type CutLine} from "./dissection";
import type {AtlasRenderer} from "./studio";
import type {SectionStage} from "./SectionStage";
import type {NoteSummary,WorkspaceMode} from "./sectionWorkspace";
import "./dissection.css";

type Props={
 db:Catalog;specimen:Specimen;choose:(id:string)=>void;close:()=>void;initial:Look;
 headerActions?:ReactNode;backText?:string;
};
type BenchProps=Props&{
 look:Look;setLook:(v:Look)=>void;light:boolean;setLight:(v:boolean)=>void;
 draw:boolean;setDraw:(v:boolean)=>void;reload:()=>void;
 tool:WorkspaceMode;setTool:(v:WorkspaceMode)=>void;
};
type Phase="loading"|"ready"|"busy"|"open"|"failed";
type Point={x:number;y:number};

export function VirtualDissection(props:Props){
 const dialog=useRef<HTMLDialogElement>(null);
 const [attempt,retry]=useState(0);
 const [light,setLight]=useState(false),[draw,setDraw]=useState(false);
 const [tool,setTool]=useState<WorkspaceMode>("view");
 const [look,setLook]=useState<Look>(()=>({...setMode(props.initial,"cinema"),aperture:0}));
 useEffect(()=>{
   const d=dialog.current!;
   d.showModal();
   return()=>d.close();
 },[]);
 return <dialog ref={dialog} className="ds-root" aria-label="虚拟解剖" data-look={mode(look)}
   onCancel={event=>{
     event.preventDefault();
     if(light)setLight(false);else if(draw)setDraw(false);else if(tool!=="view")setTool("view");else props.close();
   }}>
   <Bench {...props} key={props.specimen.id+":"+attempt} draw={draw} setDraw={setDraw}
    light={light} setLight={setLight} look={look} setLook={setLook}
    tool={tool} setTool={setTool}
    reload={()=>{setDraw(false);setLight(false);setTool("view");retry(v=>v+1)}}/>
 </dialog>;
}

function Bench({db,specimen,choose,close,look,setLook,light,setLight,draw,setDraw,reload,headerActions,backText,tool,setTool}:BenchProps){
 const host=useRef<HTMLDivElement>(null),stage=useRef<SectionStage|null>(null);
 const aPin=useRef<HTMLButtonElement>(null),bPin=useRef<HTMLButtonElement>(null);
 const aSpot=useRef<HTMLSpanElement>(null),bSpot=useRef<HTMLSpanElement>(null);
 const [phase,setPhase]=useState<Phase>("loading");
 const [engine,setEngine]=useState<{kind:AtlasRenderer;lens:boolean}>();
 const [issue,setIssue]=useState(""),[label,setLabel]=useState(""),[selected,setSelected]=useState("");
 const [pan,setPan]=useState(false);
 const badges=useRef(new Map<number,HTMLSpanElement>());
 const [notes,setNotes]=useState<NoteSummary[]>([]),[canUndo,setUndo]=useState(false);
 const [currentNote,selectNote]=useState<number>();
 const activeNote=notes.find(n=>n.id===currentNote)??notes.at(-1);
 const [placed,setPlaced]=useState(false),[hint,setHint]=useState("");
 const marking=tool==="mark",moving=tool==="move";
 useEffect(()=>{stage.current?.workspace(tool)},[tool]);
 const [plan,setPlan]=useState(()=>initialCut(specimen));
 const [angle,setAngle]=useState(62),[which,setWhich]=useState<Viewing>("pair");
 const [detail,setDetail]=useState(false);
 const [lining,setLining]=useState(false);
 const [vessels,setVessels]=useState<string[]>([]);
 const [mouth,setMouth]=useState<{index:number;side:"positive"|"negative";only:boolean}>();
 const part=db.byId.get(specimen.id)!;
 const sideView=["fish","bird","locust"].includes(part.species);
 const axes:PlaneAxis[]=sideView?["x","z","y"]:["y","x","z"];
 const names=part.species==="worm"?{x:"左右",y:"上下",z:"横断",line:"自定"}:
   sideView?{x:"横断",y:"冠状",z:"矢状",line:"自定"}:planeLabels;
 const value=Math.round(plan.fraction*1000)/10;
 const kidney=part.id==="kidney-l",shaft=part.id==="femur-l"||part.id==="humerus-l";
 const branches=!!branchSource(part.id);
 const oblique=branches&&plan.axis==="line"&&plan.normal.every((v,i)=>v===initialCut(specimen).normal[i]);
 const hasLining=branches||part.id==="heart";
 const liningName=kidney?"肾内段铸型":branches?"支气管腔铸型":"心室腔铸型";
 const open=phase==="open",busy=phase==="busy",ready=phase==="ready",active=open||ready;
 const canMove=open&&!lining&&!mouth&&which==="pair";
 const initial=useRef({look,plan});
 const [stroke,setStroke]=useState<{a:Point;b:Point;id:number}>();
 const [incomplete,setIncomplete]=useState(false);
 useEffect(()=>{
   let stopped=false;
   const fail=(e:string)=>{
     if(stopped)return;
     stopped=true;
     stage.current?.dispose();stage.current=null;
     setTool("view");setNotes([]);setUndo(false);setPlaced(false);
     setSelected("");setLining(false);setMouth(undefined);setVessels([]);setDraw(false);setLight(false);setStroke(undefined);
     setPhase("failed");setIssue(e);
   };
   import("./SectionStage").then(async({SectionStage})=>{
     if(stopped||!host.current)return;
     const instance=new SectionStage(host.current,db,part,initial.current.look,{
       engine:(kind,lens)=>setEngine({kind,lens}),pick:setSelected,fail,
       moved:setPlaced,hint:setHint,
       notes:(items,undo,id)=>{
         setNotes(items);setUndo(undo);
         selectNote(current=>id??(items.some(n=>n.id===current)?current:items.at(-1)?.id));
       },
       projectNotes:points=>{
         const byId=new Map(points.map(p=>[p.id,p]));
         for(const [id,node] of badges.current){
           const p=byId.get(id);
           node.style.visibility=p?"visible":"hidden";
           if(!p)continue;
           node.style.transform="translate(" + p.x + "px," + p.y + "px)";
           node.dataset.left=String(p.left);node.dataset.compact=String(p.compact);
         }
       },
       marks:(a,b)=>{
         for(const [node,p] of [[aSpot.current,a],[bSpot.current,b]] as const){
           if(!node)continue;
           node.style.visibility=p?"visible":"hidden";
           if(p)node.style.transform="translate("+(p[0]-10)+"px,"+(p[1]-10)+"px)";
         }
       },
       pins:(a,b)=>{
         for(const [pin,p] of [[aPin.current,a],[bPin.current,b]] as const){
           if(!pin)continue;
           pin.style.visibility=p?"visible":"hidden";
           if(p)pin.style.transform="translate("+Math.round(p[0]-17)+"px,"+Math.round(p[1]-17)+"px)";
         }
       }
     });
     stage.current=instance;
     await instance.start(initial.current.plan);
     if(!stopped)setPhase("ready");
   }).catch(()=>fail("标本载入失败，请检查本机服务后重试。"));
   return()=>{stopped=true;stage.current?.dispose();stage.current=null};
 },[db,part,setDraw,setLight,setTool]);
 function changePlan(next:CutLine){
   setDraw(false);setStroke(undefined);setIncomplete(false);setIssue("");setPlan(next);
   stage.current?.guide(next);
 }
 function pointer(e:PointerEvent<SVGSVGElement>){
   const r=e.currentTarget.getBoundingClientRect();
   return {x:e.clientX-r.left,y:e.clientY-r.top};
 }
 function finishLine(e:PointerEvent<SVGSVGElement>){
   if(!stroke||stroke.id!==e.pointerId)return;
   if(stage.current?.presenting){setStroke(undefined);setIssue("视角正在更新，请等画面稳定后再画线。");return}
   const line=stage.current?.line(stroke.a,pointer(e));
   setStroke(undefined);
   if(!line){setIssue("切线没有穿过标本。请从一侧划到另一侧。");return}
   changePlan(line);
 }
 async function separate(){
   const current=stage.current;
   if(!current||!ready||draw)return;
   setIssue("");setIncomplete(false);setPhase("busy");setLight(false);setTool("view");
   try{
     const result=await current.open(62);
     if(stage.current!==current)return;
     if(!result){
       setIncomplete(true);setIssue("此处的轮廓无法完整闭合，已保留标本。可将切面移动一格再切开。");
       setPhase("ready");return;
     }
     setVessels(current.vesselIds);setLabel(result);setPhase("open");setAngle(62);setWhich("pair");setDetail(false);
   }catch{
     if(stage.current===current){setIssue("生成切面失败，原标本已保留。可重新切开。");setPhase("ready")}
   }
 }
 function adjust(next:number,side:Viewing=which,closeup=false,keep=false){
   if(moving&&side!=="pair")setTool("view");
   setAngle(next);setWhich(side);setDetail(closeup);
   stage.current?.unfold(next,side,closeup,keep);
 }
 function toggleDetail(){
   if(detail){adjust(angle,which);return}
   const side=which==="pair"?stage.current?.pickedSide()??"positive":which;
   adjust(90,side,true);
 }
 function toggleLining(){
   if(stage.current?.lining(!lining)){
     setLining(!lining);setLight(false);setIssue("");setTool("view");
   }
 }
 function showVessel(index:number,side=mouth?.side??(which==="negative"?"negative":"positive")){
   const only=mouth?.only??false;
   if(stage.current?.vessel(index,side,only)){
     setMouth({index,side,only});setLight(false);setIssue("");setTool("view");
   }
 }
 function restore(){
   setTool("view");
   setMouth(undefined);setVessels([]);
   setLining(false);stage.current?.restore();setIssue("");setPhase("ready");setLabel("");setDetail(false);
 }
 function lighting(next:Look){
   setLook(next);stage.current?.light(next);
 }
 function toggleClay(){
   const active=look.realistic?look:setMode(look,"studio");
   lighting({...active,clay:active.clay?undefined:true});
 }
 function navigate(enabled:boolean){
   setTool("view");setStroke(undefined);setDraw(false);setPan(enabled);stage.current?.pan(enabled);
 }
 function workspace(next:WorkspaceMode){
   navigate(false);setHint("");setLight(false);setTool(tool===next?"view":next);
 }
 const legend=mouth?db.byId.get(vessels[mouth.index])!.name+" · "+(mouth.side==="positive"?"A":"B")+" 面（模拟壁厚）":lining?liningName+"（示意）":open?label:draw?"划线穿过标本，松开预览":oblique?(kidney?"肾内分支":"支气管")+" · 斜切预览":plan.axis==="line"?"自定斜面":"金线标示切面位置";
 const name=(item:Specimen)=>item.title??db.byId.get(item.id)!.name;
 return <div className="ds-page" data-phase={phase} data-tool={tool} onPointerDown={e=>{
   if(light&&!(e.target as Element).closest(".at-lighting,.ds-toggle"))setLight(false);
 }}>
   <header className="ds-head">
     <button className="ds-back" onClick={close}><Icon name="left" size={16}/>{backText??"返回图谱"}</button>
     <i/><h2><Icon name="cut" size={20}/>虚拟解剖</h2>
     {headerActions}
     <button className="at-face ds-toggle" aria-label="光影设置" aria-expanded={light} disabled={!active}
       onClick={()=>setLight(!light)}><SunIcon/>{look.clay?"单色":look.cinema?"电影":look.realistic?"写实":"图解"}<Icon name="down" size={13}/></button>
   </header>
   {light&&<Lighting look={look} kind={engine?.kind} hasLens={engine?.lens} change={lighting} close={()=>setLight(false)} retry={()=>{if(!stage.current?.accelerate())setIssue("显卡加速暂时不可用，保留兼容绘制。")}}/>}
   <div className="ds-body">
     <section className="ds-scene" aria-label="标本观察区">
       <div className="ds-field">
         <div className="at-canvas" ref={host}/>
         <div className="ds-badges" aria-hidden="true">
           {notes.map(n=><span key={n.id} data-note={n.id} data-current={marking&&n.id===activeNote?.id}
             ref={el=>{if(el)badges.current.set(n.id,el);else badges.current.delete(n.id)}}>
             <i>{n.id}</i><b>{n.name}</b>
           </span>)}
         </div>
         <span className="ds-match" ref={aSpot} aria-hidden="true"/>
         <span className="ds-match" ref={bSpot} aria-hidden="true"/>
         <button className="ds-pin" ref={aPin} aria-label="单独观察 A 面" disabled={!open}
           onClick={()=>adjust(Math.max(62,angle),"positive")}>A</button>
         <button className="ds-pin" ref={bPin} aria-label="单独观察 B 面" disabled={!open}
           onClick={()=>adjust(Math.max(62,angle),"negative")}>B</button>
         {draw&&ready&&<svg className="ds-draw" aria-label="在标本上画切线"
           onPointerDown={e=>{
             if(!e.isPrimary||e.button!==0){setStroke(undefined);return}
             if(stage.current?.presenting){setStroke(undefined);setIssue("视角正在更新，请等画面稳定后再画线。");return}
             const p=pointer(e);e.currentTarget.setPointerCapture(e.pointerId);
             setIssue("");setStroke({a:p,b:p,id:e.pointerId});
           }}
           onPointerMove={e=>{if(stroke&&e.pointerId===stroke.id)setStroke({...stroke,b:pointer(e)})}}
           onPointerUp={finishLine} onPointerCancel={()=>setStroke(undefined)}>
           {stroke&&<>
             <line x1={stroke.a.x} y1={stroke.a.y} x2={stroke.b.x} y2={stroke.b.y}/>
             <circle cx={stroke.a.x} cy={stroke.a.y} r="4"/><circle cx={stroke.b.x} cy={stroke.b.y} r="4"/>
           </>}
         </svg>}
       </div>
       <div className="ds-key" role="status" data-open={open} data-busy={busy}><i/>{phase==="loading"?"载入标本":phase==="failed"?"无法显示标本":busy?"正在切开标本":marking?hint||"点表面标注 · 拖动旋转":moving?hint||"拖动 A 或 B 半块":legend}</div>
       {selected&&<div className="ds-readout"><Icon name="locate" size={14}/>{selected}</div>}
       {!active&&!busy&&<div className="ds-message" role="status">
         {phase==="failed"?<>{issue}<button onClick={reload}>重新载入</button></>:<><i/>正在载入模型</>}
       </div>}
       <div className="at-tools ds-tools" role="toolbar" aria-label="标本操作">
         <Tool title="旋转标本" icon="rotate" pressed={!draw&&!pan&&tool==="view"} disabled={!active} action={()=>navigate(false)}/>
         <Tool title="平移标本" icon="hand" pressed={!draw&&pan} disabled={!active} action={()=>navigate(true)}/>
         <i/>
         <Tool title="缩小标本" icon="minus" disabled={!active||draw} action={()=>stage.current?.zoom(.8)}/>
         <Tool title="放大标本" icon="plus" disabled={!active||draw} action={()=>stage.current?.zoom(1.25)}/>
         <i/>
         <Tool title="近看选中位置" icon="locate" disabled={!active||draw||!selected} action={()=>stage.current?.inspect()}/>
         <Tool title="单色查看立体结构" icon="cube" pressed={!!look.clay} disabled={!active||draw} action={toggleClay}/>
         <Tool title="视角复位" icon="reset" disabled={!active||draw} action={()=>{if(!lining&&!mouth)setDetail(false);stage.current?.home()}}/>
       </div>
     </section>
     <aside className="ds-panel" aria-label="解剖工具">
       <div className="ds-section ds-intro">
         <div className="ds-title"><b>选择标本</b><small>{specimens.length} 个标本</small></div>
         <label className="ds-specimen">
           <Thumb id={part.id} part/>
           <span><b>{name(specimen)}</b><small>{specimen.alias??part.en}</small></span>
           <Icon name="down" size={16}/>
           <select aria-label="选择标本" value={part.id} onChange={e=>{
             setDraw(false);setLight(false);setTool("view");choose(e.target.value)
           }}>
             {specimens.map(s=><option key={s.id} value={s.id}>{name(s)}</option>)}
           </select>
         </label>
       </div>
       <div className="ds-workspace" role="group" aria-label="标注与摆放">
         <div className="ds-modes">
           <button className="ds-action" aria-label="定点标注" aria-pressed={marking} disabled={!active}
             onClick={()=>workspace("mark")}><Icon name="label" size={16}/>定点标注{notes.length>0&&<small>{notes.length}</small>}</button>
           {canMove&&<>
             <button className="ds-action" aria-pressed={moving} onClick={()=>workspace("move")}>
               <Icon name="hand" size={16}/>移动两半</button>
             <button className="ds-action ds-arrange-reset" disabled={!placed} aria-label="两半归位"
               onClick={()=>{stage.current?.resetPieces();setHint("")}}>归位</button>
           </>}
         </div>
         {moving&&<p>拖动一半，另一半保持不动。切回旋转后可换角度再移动。</p>}
         {marking&&<div className="ds-editor">
           {activeNote?<div className="ds-naming">
             <select aria-label="选择标注" value={activeNote.id} onChange={e=>selectNote(Number(e.target.value))}>
               {notes.map(n=><option key={n.id} value={n.id}>{n.id} · {n.name}</option>)}
             </select>
             <input key={activeNote.id+":"+activeNote.name} aria-label="标注名称" placeholder="输入标注名称"
               defaultValue={activeNote.name} maxLength={24} autoComplete="off" onFocus={e=>e.currentTarget.select()}
               onBlur={e=>{
                 const name=e.currentTarget.value.trim()||activeNote.name;
                 e.currentTarget.value=name;
                 if(name!==activeNote.name)stage.current?.renameNote(activeNote.id,name);
               }} onKeyDown={e=>{
                 if(e.nativeEvent.isComposing)return;
                 if(e.key==="Enter"){e.preventDefault();e.currentTarget.blur()}
                 if(e.key==="Escape"){e.preventDefault();e.currentTarget.value=activeNote.name;e.currentTarget.blur()}
               }}/>
           </div>:<p>点在模型表面添加标注。标注只保留在本次标本中。</p>}
           <div className="ds-edits">
             <button aria-label="撤销标注" disabled={!canUndo} onClick={()=>stage.current?.undoNote()}><Icon name="undo" size={14}/>撤销</button>
             <button aria-label="删除当前标注" disabled={!activeNote} onClick={()=>stage.current?.removeNote(activeNote?.id)}>删除</button>
             <button aria-label="清空标注" disabled={!notes.length} onClick={()=>stage.current?.removeNote()}>清空</button>
             <button onClick={()=>navigate(false)}>完成标注</button>
           </div>
         </div>}
       </div>
       <div className="ds-section ds-controls">
         <div className="ds-title"><b>{mouth?"血管断口":lining?"观察内腔":open?"观察切面":"设置切面"}</b>
           {mouth?<small aria-live="polite">{mouth.index+1} / {vessels.length}</small>:lining?<small>{liningName}</small>:open?<small>{oblique?"分支斜切":names[plan.axis]} · {value}%</small>:
             <button type="button" className="at-text" disabled={!ready} onClick={()=>changePlan(initialCut(specimen))}>恢复默认</button>}
           {open&&!mouth&&!lining&&vessels.length>0&&<button className="at-text ds-vessel" onClick={()=>showVessel(0)}><Icon name="locate" size={14}/>血管断口</button>}
         </div>
         {mouth?<>
           <div className="ds-options" role="group" aria-label="同一血管的两侧断口">
             <button aria-pressed={mouth.side==="positive"} onClick={()=>showVessel(mouth.index,"positive")}>A 面</button>
             <button aria-pressed={mouth.side==="negative"} onClick={()=>showVessel(mouth.index,"negative")}>B 面</button>
           </div>
           {vessels.length>1&&<div className="ds-sides ds-mouths">
             <button className="ds-action" onClick={()=>showVessel((mouth.index+vessels.length-1)%vessels.length)}>上一个断口</button>
             <button className="ds-action" onClick={()=>showVessel((mouth.index+1)%vessels.length)}>下一个断口</button>
           </div>}
           <div className="ds-sides ds-lining">
             <button className="ds-action" aria-pressed={mouth.only} onClick={()=>{
               if(stage.current?.isolateVessel(!mouth.only))setMouth({...mouth,only:!mouth.only});
             }}><Icon name="eye" size={16}/>{mouth.only?"显示周围":"单看血管"}</button>
             <button className="ds-action ds-main" onClick={()=>{if(stage.current?.lining(false))setMouth(undefined)}}><Icon name="left" size={16}/>返回切面</button>
           </div>
         </>:lining?<button className="ds-action ds-main" onClick={toggleLining}><Icon name="left" size={16}/>返回切面</button>:!open?<>
           <div className="ds-options" role="group" aria-label="切面方向">
             {axes.map(axis=><button key={axis} aria-pressed={!draw&&plan.axis===axis} disabled={!ready}
               onClick={()=>changePlan(alignedCut(axis,50))}>{names[axis]}</button>)}
             {branches&&<button aria-pressed={!draw&&oblique} disabled={!ready} onClick={()=>changePlan(initialCut(specimen))}>分支斜切</button>}
           </div>
           <label className="ds-range">
             <span>切面位置</span><output>{value}%</output>
             <input className="at-range" type="range" aria-label="切面位置" min=".5" max="99.5" step=".5"
               value={value} disabled={!ready||draw} onChange={e=>changePlan({...plan,fraction:Number(e.target.value)/100})}/>
           </label>
           <div className={shaft?"ds-sides":undefined}>
             {shaft&&<button className="ds-action" disabled={!ready} aria-pressed={!draw&&plan.axis==="y"&&value===50}
               onClick={()=>changePlan(alignedCut("y",50))}><Icon name="locate" size={16}/>骨干中段</button>}
             <button className="ds-action ds-draw-button" disabled={!ready} aria-pressed={draw} onClick={()=>{
               setIssue("");setIncomplete(false);setTool("view");setStroke(undefined);setDraw(!draw);setLight(false)
             }}><Icon name="pen" size={17}/>{draw?"取消画线":"画切线"}</button>
           </div>
           <button className="ds-action ds-main" disabled={!ready||draw} onClick={separate}>
             <Icon name="cut" size={18}/>{busy?"正在切开…":"切开标本"}</button>
         </>:<>
           <div className="ds-options" role="group" aria-label="显示范围">
             <button aria-pressed={which==="pair"} onClick={()=>adjust(angle,"pair")}>两半</button>
             <button aria-pressed={which==="positive"} onClick={()=>adjust(Math.max(angle,62),"positive",detail)}>A 面</button>
             <button aria-pressed={which==="negative"} onClick={()=>adjust(Math.max(angle,62),"negative",detail)}>B 面</button>
           </div>
           <label className="ds-range">
             <span>展开角度</span><output>{angle}°</output>
             <input type="range" className="at-range" aria-label="展开角度" min="0" max="90" step="1"
               value={angle} onChange={e=>adjust(Number(e.target.value),which,false,true)}/>
           </label>
           <div className="ds-sides">
             <button className="ds-action" onClick={()=>adjust(90,"pair")}><Icon name="eye" size={16}/>对照切面</button>
             <button className="ds-action" aria-pressed={detail} onClick={toggleDetail}>
               <Icon name="locate" size={16}/>{detail?"退出特写":"切面特写"}</button>
           </div>
           <div className={hasLining?"ds-sides ds-lining":undefined}>
             {hasLining&&<button className="ds-action" onClick={toggleLining}><Icon name="cube" size={16}/>查看内腔</button>}
             <button className="ds-action ds-main" onClick={restore}><Icon name="undo" size={18}/>复原标本</button>
           </div>
         </>}
         {issue&&phase!=="failed"&&<p className="ds-issue" role="alert">{issue}</p>}
         {ready&&incomplete&&!draw&&<div className="ds-sides ds-retry">
           {[-.5,.5].map(step=><button key={step} className="ds-action"
             disabled={value+step<.5||value+step>99.5}
             onClick={()=>changePlan({...plan,fraction:(value+step)/100})}>
             {step>0?"下一格":"上一格"} · {value+step}%</button>)}
         </div>}
       </div>
       <div className="ds-section ds-notes">
         <div className="ds-title"><b>观察提示</b><small>{specimen.material}</small></div>
         {mouth?<>
           <p>拖动标本，从斜侧看管壁。切换 A 面、B 面对比同一断口。点「单看血管」可隐藏心肌和其他血管。</p>
           <p>只在露出的断口附近模拟管壁和相邻管口的挤压。嵌入心肌的部分保留原有交界，整条血管的内腔未重建。</p>
         </>:lining?<>
           <p>{kidney?"这里将分支的内壁合拢，显示肾内段的空间形状。肾门外的连接部分已省略，因此两段分开显示。":branches?"这里将支气管的两半合拢，只展示右肺上叶范围内的主要分支。壁厚为模拟，细小末梢已简化。":"这里将两个心室的内壁分别合拢，显示心室腔的空间形状。转动观察两个腔的相对位置。"}</p>
           <p>双击局部可放大。点「返回切面」回到原来的观察位置。</p>
         </>:<>
           <p>{draw?"在标本上拖出一条直线，松开后检查金线。确认切开将沿这个平面贯穿整个模型。":specimen.note}</p>
           <p>{open?"双击表面或内壁，围绕该点旋转近看。单击切面标出对应点，再用「切面特写」切换 A、B 面。":"双击表面放大，拖动旋转。用滚轮或双指缩放，选好金线位置后点「切开标本」。"}</p>
         </>}
         <p className="ds-inspect-tip"><Icon name="cube" size={15}/>{look.clay?"再点底部立方体，恢复材质。":"点底部立方体，隐藏纹理看立体起伏。"}</p>
       </div>
       <footer><Icon name="info" size={15}/><span>教学标本 · 表面细节和切面微结构为模拟<br/>{part.id==="heart"?"心室肌壁为教学补绘，心室腔与冠脉来自 BodyParts3D。":part.source==="bp3d"?"模型来源为 BodyParts3D。":specimen.alias?"局部取自图鉴中的教学模型。":"模型为教学示意。"}</span></footer>
     </aside>
   </div>
 </div>;
}
