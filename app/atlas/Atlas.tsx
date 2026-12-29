"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {Catalog,assetRoot,atlasTitle,isolate,labelFor,removePart,sectionById,speciesOptions,toggleLayer,type SceneView,type Section,type PlaneAxis} from "./catalog";
import {Help,Inspector,LessonPanel,Lessons,Library,Navigator,Search,Tool,type InspectorTab,type Notes} from "./Panels";
import {Icon,Logo} from "./Icon";
import {lessons,lessonView,matchingLessons,type Lesson,type LessonFilter} from "./learning";
import {landing,linkForView,fromStudy} from "./navigation";
import WristControl from "./WristControl";
import {FingerPanel} from "./FingerPanel";
import {Animals} from "./Animals";
import {orientation} from "./orientation";
import {comparisonById} from "./comparisons";
import {handPoses,type FingerValues} from "./articulation";
import type {AtlasScene} from "./Scene";
import {startingLook,lookKey,mode,type Look} from "./appearance";
import {VirtualDissection} from "./VirtualDissection";
import {specimenFor,specimens} from "./dissection";
import {SunIcon,Lighting} from "./Lighting";
import type {AtlasRenderer} from "./studio";

type Modal="search"|"guide"|"courses"|"library"|"animals"|null;
type Popup="camera"|"clip"|"device"|"light"|null;
type Sheet="left"|"right"|null;
const storageKey="anatomia.atlas.study.v1";
const initialData:Notes={saved:[],entries:{},completed:[]};
function readData(db:Catalog){
 try{
   const raw=JSON.parse(localStorage.getItem(storageKey)??"{}");
   const ids=(value:unknown)=>Array.isArray(value)?value.filter(id=>db.byId.has(id)):[];
   const entries=Object.fromEntries(Object.entries(raw.entries??{}).filter(([id,t])=>db.byId.has(id)&&typeof t==="string"));
   return {saved:ids(raw.saved),entries,completed:Array.isArray(raw.completed)?raw.completed.filter((v:unknown)=>lessons.some(l=>l.id===v)):[]} as Notes;
 }catch{return initialData}
}
export default function Atlas(){
 const [db,setDb]=useState<Catalog|null>(null),[error,setError]=useState(false);
 useEffect(()=>{
   const ctrl=new AbortController();
   void fetch(assetRoot+"/index.json",{signal:ctrl.signal,cache:"no-cache"}).then(r=>{
    if(!r.ok)throw Error("index");return r.json()
   }).then(index=>{if(!ctrl.signal.aborted)setDb(new Catalog(index))}).catch(()=>{if(!ctrl.signal.aborted)setError(true)});
   return()=>ctrl.abort();
 },[]);
 if(!db)return <main className="at-root at-intro"><Logo/><b>ANATOMIA</b>{error?<><p>未能读取模型目录</p><button className="at-secondary" onClick={()=>location.reload()}>重新载入</button></>:<p>载入解剖图谱…</p>}</main>;
 return <Explorer db={db}/>;
}
function Explorer({db}:{db:Catalog}){
 const root=useRef<HTMLElement>(null),host=useRef<HTMLDivElement>(null),overlay=useRef<HTMLDivElement>(null);
 const scene=useRef<AtlasScene|null>(null),history=useRef<SceneView[]>([]);
 const [view,setView]=useState(()=>landing(db,new URLSearchParams(location.search))),viewRef=useRef(view);
 const [data,setData]=useState<Notes>(()=>readData(db)),savedData=useRef(data);
 const [renderer,setRenderer]=useState<AtlasRenderer>();
 const [lens,setLens]=useState(false);
 const [look,setLook]=useState(()=>{
   let stored=null;
   try{stored=localStorage.getItem(lookKey)}catch{/* Private browsing may disable storage. */}
   return startingLook(new URL(location.href),stored);
 });
 const lookRef=useRef(look);
 const [immersive,setImmersive]=useState(()=>new URLSearchParams(location.search).get("focus")==="1");
 function changeLook(next:Look){
   setLook(next);lookRef.current=next;
   scene.current?.setLook(next);
   try{localStorage.setItem(lookKey,JSON.stringify(next))}catch{/* Still available this session. */}
 }
 const [pending,setPending]=useState(1),[loadError,setLoadError]=useState("");
 const [facing,setFacing]=useState("front"),[tags,setTags]=useState(true),[pan,setPan]=useState(false);
 const interaction=useRef({tags,pan});
 const [comparison,setComparison]=useState(()=>comparisonById(new URLSearchParams(location.search).get("compare")));
 const [modal,setModal]=useState<Modal>(()=>comparison||new URLSearchParams(location.search).get("animals")==="1"?"animals":null);
 const [lab,setLab]=useState<string|null>(()=>modal?null:specimenFor(new URLSearchParams(location.search).get("dissect"))?.id??null);
 const [lessonFilter,setLessonFilter]=useState<LessonFilter>({group:"all",unread:false});
 // Opening a gallery link should not download and draw a whole human
 // behind the dialog. Once mounted, retain the user's camera and scene.
 const [entered,setEntered]=useState(modal!=="animals"&&!lab);
 if(!entered&&!modal&&!lab)setEntered(true);
 const lightMode=mode(look);
 useEffect(()=>{
   const url=linkForView(new URL(location.href),db,view);
   if(modal==="animals"){
     if(comparison)url.searchParams.set("compare",comparison.id);
     else url.searchParams.set("animals","1");
   }
   if(lab)url.searchParams.set("dissect",lab);else url.searchParams.delete("dissect");
   if(url.searchParams.has("look")||lightMode==="cinema")url.searchParams.set("look",lightMode);
   if(immersive)url.searchParams.set("focus","1");else url.searchParams.delete("focus");
   if(url.href!==location.href)window.history.replaceState(window.history.state,"",url);
 },[comparison,modal,lab,db,view,immersive,lightMode]);
 const [popup,setPopup]=useState<Popup>(()=>!modal&&!lab&&new URLSearchParams(location.search).get("wrist")==="1"?"device":null);
 const [canUndo,setCanUndo]=useState(false);
 const [sheet,setSheet]=useState<Sheet>(null),[tab,setTab]=useState<InspectorTab>("overview");
 const [full,setFull]=useState(false),[toast,setToast]=useState(""),notifyTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const [course,setCourse]=useState<Lesson|null>(null),[answer,setAnswer]=useState(-1);
 const [motion,setMotion]=useState(false),[fingers,setFingers]=useState<FingerValues>(handPoses.open);
 const manual=useRef(handPoses.open);
 const articulated=!course&&(view.preset==="hand"||view.preset==="hand-left");
 const bending=articulated&&motion&&!sheet;
 const bend=(values:FingerValues,smooth=false)=>{
  setFingers(values);manual.current=values;
  scene.current?.setFingers(values,smooth&&!matchMedia("(prefers-reduced-motion: reduce)").matches);
 };
 const [attempt,setAttempt]=useState(0);
 const previousFocus=useRef<HTMLElement|null>(null);
 const modalRef=useRef<HTMLDivElement>(null);
 const notify=useCallback((text:string)=>{
   setToast(text);if(notifyTimer.current)clearTimeout(notifyTimer.current);
   notifyTimer.current=setTimeout(()=>setToast(""),2600);
 },[setToast]);
 const change=useCallback((next:SceneView,record=true)=>{
  const before=viewRef.current;
  if(before===next)return;
  if(record){history.current.push(before);if(history.current.length>32)history.current.shift()}
  setCanUndo(history.current.length>0);
  if(next.cameraId!==before.cameraId)next={...next,cameraId:before.cameraId+1};
  viewRef.current=next;setView(next);
 },[setCanUndo,setView]);
 const focusClick=useCallback((id:string)=>{
   const cur=viewRef.current;
   if(!cur.ids.includes(id))return;
   change({...cur,selected:id},false);
   setPopup(null);setTab("overview");
 },[change,setPopup,setTab]);
 useEffect(()=>{
  if(!entered)return;
  let cancelled=false;
  import("./Scene").then(({AtlasScene})=>{
    if(cancelled||!host.current||!overlay.current)return;
    const instance=new AtlasScene(host.current,overlay.current,db,{
      select:focusClick,renderer:setRenderer,lens:setLens,fail:setLoadError,camera:setFacing,loading:left=>setPending(left)
    });
    scene.current=instance;instance.setLook(lookRef.current);instance.apply(viewRef.current);
    instance.setFingers(manual.current);
    instance.labelsVisible(interaction.current.tags);instance.setPan(interaction.current.pan);
  }).catch(()=>{if(!cancelled){setPending(0);setLoadError("三维视图初始化失败，请重新载入。")}});
  return()=>{cancelled=true;scene.current?.dispose();scene.current=null};
  // A single renderer owns a single canvas. Small UI changes never recreate WebGL.
 },[db,focusClick,attempt,entered]);
 useEffect(()=>{scene.current?.apply(view)},[view]);
 useEffect(()=>{interaction.current.tags=tags;scene.current?.labelsVisible(tags)},[tags]);
 useEffect(()=>{interaction.current.pan=pan;scene.current?.setPan(pan)},[pan]);
 useEffect(()=>{
  const onFull=()=>setFull(document.fullscreenElement===root.current);
  const onStore=(event:StorageEvent)=>{if(event.key===storageKey){const updated=readData(db);savedData.current=updated;setData(updated)}};
  const outside=(e:PointerEvent)=>{
    const target=e.target as Element;
    if(!target.closest(".at-fly,.at-connect,.at-face,.at-tools"))setPopup(null);
  };
  document.addEventListener("fullscreenchange",onFull);window.addEventListener("storage",onStore);
  document.addEventListener("pointerdown",outside);
  return()=>{document.removeEventListener("fullscreenchange",onFull);window.removeEventListener("storage",onStore);document.removeEventListener("pointerdown",outside);if(notifyTimer.current)clearTimeout(notifyTimer.current)};
 },[db]);
 useEffect(()=>{
  if(!modal)return;
  const target=modalRef.current?.querySelector<HTMLElement>("input")??modalRef.current?.querySelector<HTMLElement>("button");
  target?.focus();
  return()=>previousFocus.current?.focus();
 },[modal]);
 const selected=db.byId.get(view.selected)!;
 const species=speciesOptions.find(s=>s.id===view.species)!;
 function persist(value:Notes){
   savedData.current=value;setData(value);
   try{localStorage.setItem(storageKey,JSON.stringify(value))}catch{notify("浏览器存储不可用，本次更改仅在当前页面保留")}
 }
 function showModal(next:Modal){
   previousFocus.current=document.activeElement as HTMLElement;
   if(next==="courses")setLessonFilter({group:view.species==="human"?"all":view.species,unread:false});
   if(next==="animals")setComparison(undefined);
   setSheet(null);setPopup(null);setModal(next);
 }
 function dissect(){
   const specimen=specimenFor(view.selected)??specimens.find(s=>view.preset!=="overview"&&view.ids.includes(s.id))??specimens[0];
   setSheet(null);setPopup(null);setLab(specimen.id);
 }
 function togglePopup(next:Popup){setSheet(null);setPopup(p=>p===next?null:next)}
 function preset(id:string,keep=false){
   setMotion(false);bend(handPoses.open);
   setModal(null);
   change(db.preset(id,view.cameraId+1));setPan(false);setTab("overview");setSheet(null);setCourse(null);
   if(!keep)setPopup(null);
 }
 function jump(id:string,nextTab:InspectorTab="overview"){
   setMotion(false);bend(handPoses.open);
   change(db.jump(id,viewRef.current));setTab(nextTab);setCourse(null);setModal(null);setPopup(null);
   setSheet(nextTab==="note"&&matchMedia("(max-width:1060px)").matches?"right":null);
 }
 function undo(){
   const prev=history.current.pop();
   if(!prev){notify("没有可以撤销的操作");return}
   change({...prev,cameraId:view.cameraId+1},false);setCourse(null);setPopup(null);
 }
 function reset(){
   bend(handPoses.open);
   const cur=viewRef.current;
   const topic=comparisonById(cur.topic),example=topic?.examples.find(e=>e.section===cur.preset);
   const next=course?lessonView(db,course,cur.selected,cur.cameraId+1):
     topic&&example?fromStudy(db,topic.id,example,cur.selected,cur.cameraId+1):
     cur.preset==="custom"?{...cur,opacity:{},clip:null,fitting:cur.ids,cameraId:cur.cameraId+1}:db.preset(cur.preset,cur.cameraId+1);
   change({...next,selected:next.ids.includes(cur.selected)?cur.selected:next.selected});
   setPan(false);setPopup(null);
 }
 function toggleStar(){
   const id=selected.id,saved=data.saved.includes(id);
   persist({...data,saved:saved?data.saved.filter(v=>v!==id):[id,...data.saved]});
   notify(saved?"已取消收藏":"已加入我的收藏");
 }
 function note(t:string){const entries={...savedData.current.entries};if(t)entries[selected.id]=t;else delete entries[selected.id];persist({...savedData.current,entries})}
 function focus(){
   if(articulated)bend(handPoses.open);
   change(db.jump(view.selected,view));setSheet(null);
 }
 function toggleBend(){
   if(!bending&&view.fitting.length!==view.ids.length){
     change({...view,clip:null,fitting:view.ids,cameraId:view.cameraId+1});
   }
   setImmersive(false);setMotion(!bending);setPopup(null);setSheet(null);
 }
 function isolatePart(){change(isolate(view,db));setSheet(null)}
 function startLesson(l:Lesson,filter?:LessonFilter){
   setImmersive(false);setLessonFilter(filter??{group:sectionById(l.section).species??"human",unread:false});
   setMotion(false);bend(handPoses.open);
   setCourse(l);setModal(null);setAnswer(-1);setPopup(null);setSheet(matchMedia("(max-width:1060px)").matches?"right":null);setTags(true);
   change(lessonView(db,l,l.ids[0],view.cameraId+1));
   notify("学习任务已开启");
 }
 function exitLesson(){
   if(course&&view.preset==="custom")change(lessonView(db,course,view.selected,view.cameraId+1),false);
   setCourse(null);setSheet(null);setTab("overview");
 }
 function lessonStep(index:number){
   if(!course)return;
   change(lessonView(db,course,course.ids[index]??view.selected,view.cameraId+1));setSheet(null);
 }
 function chooseAnswer(index:number){
   if(!course)return;
   setAnswer(index);
   if(course.answer===index&&!data.completed.includes(course.id))persist({...data,completed:[...data.completed,course.id]});
 }
 function toggleFocus(){
   setPopup(null);setSheet(null);setMotion(false);setImmersive(value=>!value);
 }
 async function fullscreen(){
   try{if(document.fullscreenElement)await document.exitFullscreen();else if(root.current?.requestFullscreen)await root.current.requestFullscreen();else setFull(v=>!v)}
   catch{setFull(v=>!v)}
 }
 function copyLink(){
   const url=linkForView(new URL("/",location.href),db,view,true);
   if(!navigator.clipboard){notify("当前浏览器不支持访问剪贴板");return}
   void navigator.clipboard.writeText(url.href).then(()=>notify("已复制当前结构的本机链接")).catch(()=>notify("当前浏览器限制剪贴板访问"));
 }
 function clip(axis:PlaneAxis,value=.5,reverse=false,record=true){
   change({...viewRef.current,clip:{axis,value,reverse}},record);
 }
 function toggleLayerSection(s:Section){
   const next=toggleLayer(view,s,db);
   if(next===view){notify("至少需要保留一个可见结构");return}
   change(next);setCourse(null);
 }
 function keydown(e:KeyboardEvent){
  if(lab||e.isComposing)return;
  if(e.key==="Escape"){
    if(modal)setModal(null);else if(popup)setPopup(null);else if(sheet)setSheet(null);else if(immersive)setImmersive(false);else if(bending)setMotion(false);else if(view.clip)change({...view,clip:null});
    return;
  }
  if(modal){
   if(e.key==="Tab"&&modalRef.current){
    const controls=modalRef.current.querySelectorAll<HTMLElement>("input,button:not(:disabled):not([hidden]),select,canvas[tabindex],a[href]");
    if(e.shiftKey&&document.activeElement===controls[0]){e.preventDefault();controls.item(controls.length-1)?.focus()}
    else if(!e.shiftKey&&document.activeElement===controls.item(controls.length-1)){e.preventDefault();controls[0]?.focus()}
   }
   return;
  }
  if((e.target as Element)?.closest("input,textarea,select,[contenteditable=true]"))return;
  const cmd=e.ctrlKey||e.metaKey,key=e.key.toLowerCase();
  if((cmd&&key==="k")||key==="/"){e.preventDefault();showModal("search");return}
  if(cmd&&key==="z"){e.preventDefault();undo();return}
  if(cmd||e.altKey)return;
  if(key==="m")toggleFocus();
  if(key==="r")reset();
  if(key==="i")isolatePart();
  if(key==="f")focus();
  if(key==="+"||key==="=")scene.current?.zoom(1.2);
  if(key==="-")scene.current?.zoom(.83);
  if(key==="l")setTags(!tags);
  if(key==="?")showModal("guide");
  if((e.target as Element)?.tagName==="CANVAS"&&key.startsWith("arrow")){
    e.preventDefault();scene.current?.rotate(key==="arrowleft"?-.12:key==="arrowright"?.12:0,key==="arrowup"?-.12:key==="arrowdown"?.12:0);
  }
 }
 useEffect(()=>{window.addEventListener("keydown",keydown);return()=>window.removeEventListener("keydown",keydown)});
 const nextCourse=course?matchingLessons(lessonFilter,data.completed,course)[0]:undefined;
 const clipSetting=view.clip;
 const {labels,axes}=orientation(view,selected);
 const titles={guide:"使用指南",search:"搜索图谱",library:"我的学习",courses:"学习课程",animals:"动物图鉴"};
 return <main className={"at-root"+(full?" expanded":"")+(immersive?" at-immersive":"")} data-look={lightMode} ref={root}>
  <header className="at-header">
    <button className="at-brand" onClick={()=>preset("overview")} aria-label="ANATOMIA 图谱首页"><Logo/><b>ANATOMIA</b></button>
    <nav aria-label="主导航">
      <button className={!course?"current":""} onClick={()=>{exitLesson();setModal(null)}}><Icon name="atlas"/>解剖图谱</button>
      <button onClick={()=>showModal("animals")}><Icon name="animal"/>动物图鉴</button>
      <button onClick={dissect} className="at-dissect"><Icon name="cut"/>虚拟解剖</button>
      <button className={course?"current":""} onClick={()=>showModal("courses")}><Icon name="book"/>学习课程</button>
      <button onClick={()=>showModal("library")}><Icon name="pin"/>我的学习</button>
      <a href="/lab"><Icon name="lab"/>实验台</a>
    </nav>
    <div className="at-user-tools">
     <a className="at-pen" href="/camera-color-pen" title="打开红笔预览"><Icon name="pen" size={17}/><span>红笔</span></a>
     <WristControl open={popup==="device"} toggle={()=>togglePopup("device")} close={()=>setPopup(null)} hand={()=>preset("hand",true)} onHand={view.preset==="hand"} scene={scene}/>
     <Tool icon="help" title="使用指南" action={()=>showModal("guide")}/>
    </div>
  </header>
  <div className={"at-body"+(bending?" bending":"")}>
   {sheet&&<button aria-label="关闭侧栏" className="at-shade" onClick={()=>setSheet(null)}/>}
   <aside className={"at-left"+(sheet==="left"?" sheet":"")} aria-label="图谱目录">
    <Navigator view={view} db={db} jump={jump} preset={preset} toggle={toggleLayerSection} close={()=>setSheet(null)} help={()=>showModal("guide")} openSearch={()=>showModal("search")}/>
   </aside>
   <section className="at-stage" aria-label="图谱视图">
    <div className="at-vignette"/>
    <div className="at-canvas" ref={host}/>
    <div className="at-annotations" ref={overlay}/>
    <div className="at-stage-top">
      <div className="at-crumb"><button aria-label="展开目录" className="at-mob at-icon" onClick={()=>setSheet("left")}><Icon name="menu"/></button>
      <span>{species.name}</span><Icon name="right" size={13}/><b>{course?course.name:atlasTitle(view.preset)}</b></div>
      <div className="at-inline">
       <button className="at-face at-light-toggle" aria-label="光影设置" title="光影设置" aria-expanded={popup==="light"} onClick={()=>togglePopup("light")}><SunIcon/><span>{look.cinema?"电影":look.realistic?"写实":"图解"}</span></button>
       <button className="at-face" onClick={()=>togglePopup("camera")} aria-expanded={popup==="camera"}><Icon name="cube" size={17}/>{labels[facing]}<Icon name="down" size={13}/></button>
       <button className="at-face at-focus-toggle" aria-label={immersive?"退出沉浸观察":"沉浸观察"} title={(immersive?"退出沉浸观察":"沉浸观察")+" (M)"} onClick={toggleFocus}>
        {immersive?<><Icon name="collapse" size={16}/>退出</>:<svg width="17" height="17" viewBox="0 0 20 20" stroke="currentColor" fill="none" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M2 7V3h5M13 3h5v4M2 13v4h5M13 17h5v-4"/><circle cx="10" cy="10" r="3.2"/></svg>}
       </button>
       <Tool icon={full?"collapse":"expand"} title={full?"退出全屏":"全屏浏览"} action={fullscreen}/>
      </div>
    </div>
    {popup==="light"&&<Lighting look={look} change={changeLook} kind={renderer} hasLens={lens} close={()=>setPopup(null)}
      retry={()=>{if(!scene.current?.tryAcceleration())notify("显卡加速仍不可用，继续使用三维兼容模式")}}/>}
    {popup==="camera"&&<div className="at-fly at-facing">{Object.entries(labels).map(([key,text])=><button className={facing===key?"current":""} key={key} onClick={()=>{scene.current?.face(key);setPopup(null)}}>{text}</button>)}</div>}
    {pending>0&&!loadError&&<div className="at-loading" role="status"><i/>正在载入模型</div>}
    {loadError&&<div className="at-failure" role="alert"><p>{loadError}</p><button onClick={()=>{setLoadError("");if(scene.current)scene.current.retry();else setAttempt(v=>v+1)}}>重新载入</button></div>}
    <div className="at-stage-status"><span><i/>{view.ids.length} 个结构</span>
      {articulated&&<button className="at-gesture-open" aria-pressed={bending} onClick={toggleBend}><Icon name="hand" size={14}/>{bending?"收起手势":"手指演示"}</button>}
      {articulated&&!bending&&fingers.some(n=>n>0)&&<span className="at-bend-status">手动演示中</span>}
      {specimenFor(selected.id)&&view.preset!=="overview"&&!articulated&&!view.clip&&
       <button className="at-section-entry" onClick={dissect}><Icon name="cut" size={15}/>解剖此标本</button>}
      {view.clip&&<button onClick={()=>change({...view,clip:null})}>关闭剖面 <Icon name="close" size={13}/></button>}</div>
    <div className="at-bottom">
     {popup==="clip"&&<div className="at-fly at-slice">
       <div className="at-fly-title"><b>剖面观察</b><button className="at-text" onClick={()=>{change({...view,clip:null});setPopup(null)}}>关闭剖面</button></div>
       <div className="at-inline">{axes.map(([axis,label])=><button className={clipSetting?.axis===axis?"selected":""} key={axis} onClick={()=>clip(axis)}>{label}</button>)}</div>
       <div className="at-inline"><input type="range" className="at-range" step="1" min="1" max="99" aria-label="剖面位置" value={Math.round((clipSetting?.value??.5)*100)} onChange={e=>clip(clipSetting?.axis??"x",Number(e.target.value)/100,!!clipSetting?.reverse,false)}/>
       <button onClick={()=>clip(clipSetting?.axis??"x",clipSetting?.value,!clipSetting?.reverse)}>反向</button></div>
     </div>}
     <div className="at-tools" role="toolbar" aria-label="模型操作">
      <Tool title="旋转模型" icon="rotate" pressed={!pan} action={()=>setPan(false)}/>
      <Tool title="平移模型" icon="hand" pressed={pan} action={()=>setPan(true)}/>
      <i/><Tool title="缩小" icon="minus" action={()=>scene.current?.zoom(.8)}/><Tool title="放大" icon="plus" action={()=>scene.current?.zoom(1.25)}/>
      <i/><Tool title="显示标注" icon="label" pressed={tags} action={()=>setTags(!tags)}/>
      <Tool title="剖面观察" icon="cut" pressed={!!view.clip} action={()=>{togglePopup("clip");if(!view.clip)clip("x")}}/>
      <i/><Tool title="撤销更改" icon="undo" disabled={!canUndo} action={undo}/><Tool title="复位视图" icon="reset" action={reset}/>
     </div>
     <p className="at-hint">拖动旋转 <i/> 滚轮缩放 <i/> 右键平移</p>
    </div>
    <div className="at-mobile-selection"><button onClick={()=>setSheet("right")}><Icon name={course?"book":"cube"}/><b>{course?"学习任务":labelFor(selected)}</b><Icon name="right" size={14}/></button></div>
    {toast&&<div className="at-toast" role="status">{toast}</div>}
   </section>
   <aside className={"at-right"+(sheet==="right"?" sheet":"")+(bending?" bend-visible":"")} aria-label={bending?"手势控制":"所选结构"}>
    {bending?<FingerPanel left={view.preset==="hand-left"} values={fingers} change={bend} close={()=>setMotion(false)}
       switchSide={id=>{change(db.preset(id,view.cameraId+1));setTab("overview");setPopup(null)}}/>:
     course?<LessonPanel key={course.id} lesson={course} current={course.ids.indexOf(view.selected)} step={lessonStep} choose={chooseAnswer} answer={answer} next={()=>{if(nextCourse)startLesson(nextCourse,lessonFilter);else{exitLesson();setModal("courses")}}}
      done={!nextCourse} exit={exitLesson} show={id=>db.byId.get(id)?.name??id}
      isolated={view.preset==="custom"} solo={isolatePart} restore={()=>lessonStep(-1)} selected={labelFor(selected)}/>:
     <Inspector db={db} view={view} part={selected} select={focusClick} data={data} toggleStar={toggleStar} note={note} tab={tab} changeTab={setTab}
       focus={focus} isolate={isolatePart} hide={()=>change(removePart(view,selected.id))} opacity={v=>change({...view,opacity:{...view.opacity,[selected.id]:v}},false)}
       close={()=>setSheet(null)} jump={jump} start={startLesson}/>}
    {!course&&!bending&&<button className="at-copy" onClick={copyLink}><Icon name="link" size={15}/>复制结构链接</button>}
   </aside>
  </div>
  <nav className="at-mobile-nav" aria-label="移动端主导航">
    <button onClick={()=>setSheet("left")}><Icon name="atlas"/>目录</button>
    <button onClick={()=>showModal("animals")} aria-label="动物图鉴"><Icon name="animal"/>动物</button>
    <button onClick={dissect} aria-label="虚拟解剖" className="at-dissect"><Icon name="cut"/>解剖</button>
    <button onClick={()=>showModal("search")}><Icon name="search"/>搜索</button>
    <button onClick={()=>course?setSheet("right"):showModal("courses")}><Icon name="book"/>课程</button>
    <button onClick={()=>showModal("library")}><Icon name="pin"/>我的学习</button>
    <a href="/lab"><Icon name="lab"/>实验台</a>
  </nav>
  {lab&&<VirtualDissection specimen={specimenFor(lab)!} db={db} choose={setLab} close={()=>setLab(null)} initial={look}/>}
  {modal&&<div className="at-curtain" onMouseDown={e=>{if(e.target===e.currentTarget)setModal(null)}}>
   <div role="dialog" aria-modal="true" aria-label={titles[modal]} ref={modalRef} className={"at-modal at-modal-"+modal}>
    <div className="at-modal-head"><h2>{titles[modal]}</h2><Tool icon="close" title="关闭" action={()=>setModal(null)}/></div>
    {modal==="animals"?<Animals db={db} look={look} comparison={comparison} setComparison={setComparison}
      courses={animal=>{setLessonFilter({group:animal,unread:false});setModal("courses")}} open={preset} enter={(example,id)=>{
        if(!comparison)return;
        const next=fromStudy(db,comparison.id,example,id,view.cameraId+1);
        setMotion(false);bend(handPoses.open);setPan(false);setTab("overview");setSheet(null);setCourse(null);setModal(null);setPopup(null);setTags(true);
        change(next);
      }}/>:modal==="search"?<Search db={db} jump={jump}/>:modal==="courses"?<Lessons data={data} start={startLesson} filter={lessonFilter}/>:modal==="library"?<Library db={db} data={data} jump={jump}/>:<Help/>}
   </div>
  </div>}
 </main>;
}
