"use client";
import {useEffect,useEffectEvent,useRef,useState} from "react";
import {Icon} from "../Icon";
import {CameraBar,ToolShelf,Readout,Loader,ToolIcon,useBenchKeys,Identity} from "./BenchUI";
import type {PigEyeStage} from "./PigEyeStage";
import {actions,available,reviewKey,original,structures,tools,transition,visibleParts,destination,
 type State,type Action,type Structure,type Instrument,type Focus} from "./labState";

const tips:Record<Instrument,string>={
 observe:"点选结构，双击拉近。拖动环视，滚轮或双指缩放。",
 scalpel:"在巩膜上点击，查看预设切缘分开的过程。",
 scissors:"点选已打开切口的眼球外壁，观察两个半球。",
 forceps:"点选可分离的结构，观察表面与形态的变化。",
 pin:"点击组织标记名称，再次点选可以取消。"
};
const summary=(s:State)=>!s.incised?"完整眼球":!s.open?"切口已打开":s.lens&&s.gel&&s.lift?"已完成分层":s.gel?"眼底可见":"前后半球";
const observations:Record<Action,string>={
 incise:"先看眼球表面。透明凸面是角膜，外围浅色的眼球壁是巩膜。观察切缘打开时各层的厚度。",
 open:"看切口处的浅色外层和内侧深色层。展开模型后，对比含有虹膜的一半和保留眼底的一半。",
 lens:"观察虹膜后圆润的晶状体。把它移到皿里，从侧面看它的双凸轮廓。",
 gel:"留意后半球内的透明凝胶。转动视角，比较它移出前后的形态和眼底的清晰度。",
 lift:"观察血管所在的薄膜。看它局部掀起后，下面露出哪一层。"
};
const quiz=[
 {q:"分离后，哪种结构仍有明显的双凸轮廓？",a:["玻璃体","晶状体","巩膜"],correct:1,note:"晶状体保持双凸轮廓，凝胶状的玻璃体在皿中摊开。"},
 {q:"掀起视网膜后，露出的深色组织是哪一层？",a:["脉络膜","角膜","虹膜"],correct:0,note:"视网膜贴近脉络膜，脉络膜的外侧才是巩膜。"}
];
function Review({again}:{again:()=>void}){
 const [index,go]=useState(0),[answer,set]=useState(-1);
 const entry=quiz[index];
 const passed=answer===entry.correct,last=index===quiz.length-1;
 function choose(n:number){
   set(n);
   if(n===entry.correct&&last)try{localStorage.setItem(reviewKey,"done");window.dispatchEvent(new Event(reviewKey))}catch{/* available in the current session */}
 }
 return <section className="pe-group pe-review">
   <b>{passed&&last?"已完成实验复习":"观察练习 "+(index+1)+" / "+quiz.length}</b>
   <p>{entry.q}</p>
   {entry.a.map((value,i)=><button aria-pressed={answer===i} disabled={passed} key={value} onClick={()=>choose(i)}>{value}</button>)}
   {answer!==-1&&<p role="status">{passed?entry.note:"再观察两个半球和分样皿，换一个答案。"}</p>}
   {passed&&<button className="pe-wide pe-accent" onClick={()=>{if(last)again();else{set(-1);go(index+1)}}}>{last?"再做一次实验":"下一题"}</button>}
 </section>;
}
function StructureMark({id,selected,choose}:{id:Structure;selected:boolean;choose:(id:Structure,zoom:boolean)=>void}){
 return <button className="pe-mark" data-pe-mark={id} aria-pressed={selected} onClick={()=>choose(id,true)}>
  <i/><span>{structures[id].name}</span></button>;
}
type Timeline={past:State[];now:State;future:State[]};
const empty={past:[],now:original,future:[]};
export function LayerPanel({active,guided,free}:{active:boolean;guided:boolean;free:()=>void}){
 const host=useRef<HTMLDivElement>(null),view=useRef<PigEyeStage|null>(null);
 const [engine,engineIs]=useState<"gpu"|"cpu">(),[attempt,setAttempt]=useState(0);
 const [error,setError]=useState(false),[progress,setProgress]=useState<Action>();
 const [tool,setTool]=useState<Instrument>("observe"),[focus,setFocus]=useState<Focus>("desk");
 const [timeline,adopt]=useState<Timeline>(empty),[message,notice]=useState("");
 const [pinned,setPinned]=useState<Structure[]>([]),[current,select]=useState<Structure>();
 const [visible,show]=useState(true),[panel,display]=useState(true);
 const {past,now,future}=timeline;
 const disabled=!!progress||error||!engine;
 const choices=available(now),parts=visibleParts(now);
 const sample=now.open?now.gel?["lens","disc","retina","choroid"]:["lens","ciliary","gel"]:["iris","cornea","sclera","nerve"];
 const marks=[...new Set([...(current?[current]:[]),...pinned,...(guided?sample as Structure[]:[])])].filter(id=>parts.includes(id));
 function choose(next:Instrument){
  if(disabled)return;
  setTool(next);view.current?.setTool(next);notice(tips[next]);
  if(next==="pin")show(true);
 }
 function label(id:Structure){
   const was=pinned.includes(id);
   setPinned(was?pinned.filter(k=>k!==id):[...pinned,id]);
   show(true);if(was&&current===id)select(undefined);
   notice((was?"取消标记 · ":"已标记 · ")+structures[id].name);
 }
 function pick(id:Structure,zoom=false){
   if(disabled)return;
   if(!parts.includes(id)){notice("转动标本或完成分层后再观察此结构");return}
   select(id);show(true);notice(structures[id].name+" · "+structures[id].en);
   if(zoom)view.current?.view(destination(now,id));
 }
 function run(id:Action){
   const lab=view.current;
   if(disabled||!lab)return;
   if(tool!==actions[id].tool){choose(actions[id].tool);return}
   const next=transition(now,tool,id);
   if(next===now)return;
   setProgress(id);notice(actions[id].title+"…");
   lab.run(now,next,id,()=>{
     if(view.current!==lab)return;
     adopt({past:[...past,now],now:next,future:[]});
     setProgress(undefined);notice(actions[id].result);
     lab.setTool("observe");setTool("observe");
     select(id==="lift"?"retina":id==="lens"||id==="gel"?id:undefined);
   });
 }
 const toolEvent=useEffectEvent((t:Instrument)=>choose(t));
 const actEvent=useEffectEvent((id:Action)=>run(id));
 const pickEvent=useEffectEvent((id:Structure)=>tool==="pin"?label(id):pick(id));
 useEffect(()=>{
  let closed=false;
  const fail=()=>{if(!closed)setError(true)};
  import("./PigEyeStage").then(({PigEyeStage})=>{
   if(closed||!host.current)return;
   view.current=new PigEyeStage(host.current,{
    ready:engineIs,fail,tool:k=>toolEvent(k),action:id=>actEvent(id),select:id=>pickEvent(id),notice,view:setFocus
   });
  }).catch(fail);
  return()=>{closed=true;view.current?.dispose();view.current=null};
 },[attempt]);
 useEffect(()=>{if(active)view.current?.refreshMarks()});
 function restore(next:Timeline){
   adopt(next);view.current?.restore(next.now);
   select(undefined);choose("observe");notice(summary(next.now));
 }
 function step(redo=false){
   if(disabled)return;
   if(redo&&future.length)restore({now:future[0],past:[...past,now],future:future.slice(1)});
   if(!redo&&past.length)restore({now:past[past.length-1],past:past.slice(0,-1),future:[now,...future]});
 }
 function reset(){
  restore(empty);setPinned([]);show(true);view.current?.view("desk");
 }
 const retry=()=>{
  adopt(empty);setError(false);setPinned([]);select(undefined);
  engineIs(undefined);setTool("observe");setProgress(undefined);setAttempt(n=>n+1);
 };
 useBenchKeys(active&&!disabled,choose,step);
 const modes:[Focus,string][]=[["desk","全台"],["specimen","近看"]];
 if(now.open)modes.push(["anterior","前半球"],["posterior","后半球"]);
 if(now.lens)modes.push(["lens","1 号皿"]);
 if(now.gel)modes.push(["gel","2 号皿"]);
 return <div className="pe-layout" hidden={!active} data-panel={panel}>
  <section className="pe-stage" aria-label="猪眼分层操作区">
   <CameraBar key={attempt} controls={()=>view.current} choices={modes} mode={focus} disabled={disabled}
    past={!!past.length} future={!!future.length} undo={()=>step()} redo={()=>step(true)} reset={reset}/>
   <div className="pe-scene">
    <div className="pe-host" ref={host}/>
    {visible&&marks.map(id=><StructureMark key={id} id={id} selected={id===current} choose={pick}/>)}
    <button className="pe-handle" aria-expanded={panel} aria-label={panel?"收起观察面板":"展开观察面板"} onClick={()=>display(!panel)}>
     <Icon name={panel?"right":"left"} size={16}/></button>
    <Loader busy={!engine?"正在布置实验台":""} error={error} retry={retry}/>
   </div>
   <Readout message={message} engine={engine}/>
   <ToolShelf current={tool} select={choose} disabled={disabled} hint={tips[tool]}/>
  </section>
  <aside className="pe-panel" hidden={!panel} aria-label={guided?"猪眼实验课":"猪眼分层"}>
   <div className="pe-panel-head">
    <Identity id="pig-eye"/>
    <div><h2>{guided?"猪眼实验课":"猪眼分层"}</h2><small>{summary(now)} · 预设切缘</small></div>
    <button className="pe-flat" aria-label={visible?"隐藏标注":"显示标注"} disabled={disabled} onClick={()=>show(!visible)}><Icon name={visible?"eye":"hidden"}/></button>
   </div>
   <div className="pe-scroll">
    <fieldset disabled={disabled}>
    <section className="pe-group">
     {guided?<><div className="pe-group-title"><b>{choices.length?"观察任务":"分层观察完成"}</b><small>{past.length} / 5</small></div>
      <div className="pe-meter"><i style={{width:past.length*20+"%"}}/></div>
      {!!choices.length&&<p>{observations[choices[0]]}</p>}</>:<div className="pe-group-title"><b>{choices.length?"可用操作":"分离完成"}</b>
       <button className="pe-link" onClick={free}>自由划切<Icon name="right" size={13}/></button></div>}
     {choices.map(id=>{
       const act=actions[id],ready=tool===act.tool;
       return <button key={id} className={"pe-action"+(ready?" pe-accent":"")} onClick={()=>run(id)}>
        <ToolIcon id={act.tool} size={21}/><span><b>{ready?act.title:"拿起"+tools[act.tool]}</b>
         <small>{ready?"点击执行，或直接点选标本":act.title}</small></span><Icon name="arrow" size={17}/>
       </button>})}
     {!choices.length&&!guided&&<button className="pe-chip pe-wide" onClick={reset}>重新布置标本</button>}
    </section>
    {guided&&!choices.length&&<Review again={reset}/>}
    {current&&parts.includes(current)&&<section className="pe-group pe-focus-card">
     <div className="pe-group-title"><b>{structures[current].name}</b><small>{structures[current].en}</small>
      <button className="pe-link" aria-label={"固定标记"+structures[current].name} aria-pressed={pinned.includes(current)} onClick={()=>label(current)}><Icon name="pin" fill={pinned.includes(current)}/></button></div>
     <p>{structures[current].note}</p>
    </section>}
    <section className="pe-group">
     <div className="pe-group-title"><b>组织定位</b><button className="pe-link" onClick={()=>{setPinned([]);select(undefined);show(false)}}>清除标注</button></div>
     <div className="pe-structures">{parts.map(k=><button key={k} aria-pressed={current===k}
       onClick={()=>tool==="pin"?label(k):pick(k,true)}>{pinned.includes(k)&&<Icon name="pin" size={12}/>} {structures[k].name}</button>)}</div>
    </section>
    <section className="pe-group">
     <div className="pe-group-title"><b>分样皿</b></div>
     <div className="pe-list">{(["lens","gel"] as const).map((k,i)=><button key={k} disabled={!now[k]}
       onClick={()=>pick(k,true)}><i>{i+1}</i><span>{now[k]?structures[k].name:"空皿"}</span>
       {now[k]&&<Icon name="locate" size={15}/>}</button>)}</div>
    </section>
    <p className="pe-foot">按预设切缘分离。形变、反光和组织附着为教学模拟。</p>
    </fieldset>
   </div>
  </aside>
 </div>;
}
