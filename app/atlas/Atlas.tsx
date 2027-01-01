"use client";
import {offlinePictures,readAsset,sitePath} from "./resources";
import {DiskPanel} from "./DiskPanel";
import {useCallback,useEffect,useRef,useState} from "react";
import {Catalog,assetRoot,atlasTitle,isolate,labelFor,removePart,speciesOptions,toggleLayer,type SceneView,type Section,type PlaneAxis} from "./catalog";
import {Help,Inspector,Navigator,Search,Tool,type InspectorTab,type Notes} from "./Panels";
import {Icon,Logo} from "./Icon";
import {lessons,lessonView,type Lesson} from "./learning";
import {ClassHeader,LessonPanel,StudyCenter} from "./StudyCenter";
import {courseList,groupOf,progressKey,readStudy,writeStudy,type StudyHome,type StudyRoute} from "./studyRoute";
import {commitStudy,lastProgress,studyKey as storageKey,writeStudyNotes,type ApplyStudy} from "./studyFile";
import {landing,linkForView,fromStudy} from "./navigation";
import WristControl from "./WristControl";
import {FingerPanel} from "./FingerPanel";
import {Animals} from "./Animals";
import {orientation} from "./orientation";
import {comparisonById} from "./comparisons";
import {handPoses,type FingerValues} from "./articulation";
import type {AtlasScene} from "./Scene";
import {startingLook,writeLook,lookKey,mode,type Look} from "./appearance";
import dynamic from "next/dynamic";
import {assemblyOf} from "./porcine/assemblyCatalog";
import {readBench,writeBench,type BenchRoute} from "./porcine/benchRoute";
import {VirtualDissection} from "./VirtualDissection";
import {specimenFor,specimens} from "./dissection";
import {SunIcon,Lighting} from "./Lighting";
import type {AtlasRenderer} from "./studio";

const Workbench=dynamic(()=>import("./porcine/Workbench"),{ssr:false,loading:()=> <div className="at-bench-loading" role="status">正在准备实验台</div>});

type Modal="search"|"guide"|"animals"|"disk"|null;
type Popup="camera"|"clip"|"device"|"light"|null;
type Sheet="left"|"right"|null;
type ExploreSession={
 view:SceneView;undo:SceneView[];pose?:ReturnType<AtlasScene["bookmark"]>;
 tags:boolean;pan:boolean;motion:boolean;fingers:FingerValues;tab:InspectorTab;immersive:boolean;
};
function lastLesson(){
 try{return lastProgress(localStorage)}catch{return null}
}
const initialData:Notes={saved:[],entries:{},completed:[]};
function readData(db:Catalog){
 try{
   const raw=JSON.parse(localStorage.getItem(storageKey)??"{}");
   const ids=(value:unknown)=>Array.isArray(value)?value.filter(id=>db.byId.has(id)):[];
   const entries=Object.fromEntries(Object.entries(raw.entries??{}).filter(([id,t])=>db.byId.has(id)&&typeof t==="string"));
   const completed=Array.isArray(raw.completed)?raw.completed.filter((v:unknown)=>lessons.some(l=>l.id===v)):[];
   return {saved:[...new Set(ids(raw.saved))],entries,completed:[...new Set(completed)]} as Notes;
 }catch{return initialData}
}
export default function Atlas(){
 const [db,setDb]=useState<Catalog|null>(null),[error,setError]=useState(false);
 useEffect(()=>{
   const ctrl=new AbortController();
   void readAsset(assetRoot+"/index.json",{signal:ctrl.signal,cache:"no-cache"}).then(r=>{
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
 const [initial]=useState(()=>{
   const params=new URLSearchParams(location.search);
   const study=readStudy(params),free=landing(db,params);
   const course=study?.lesson;
   return {study,free,immersive:params.get("focus")==="1",
    view:course?lessonView(db,course,course.ids[study.step??0],free.cameraId+1):free};
 });
 const [study,setStudy]=useState(initial.study);
 const course=study?.lesson,hub=study&&!course?study.home:null;
 const [query,setQuery]=useState("");
 const [progress,setProgress]=useState(lastLesson);
 const savedSession=useRef<ExploreSession|null>(initial.study?.lesson?{
  view:initial.free,undo:[],tags:true,pan:false,motion:false,fingers:handPoses.open,tab:"overview",immersive:initial.immersive,
 }:null);
 const returning=useRef<ExploreSession["pose"]>(undefined);
 const [view,setView]=useState(initial.view),viewRef=useRef(view);
 const [data,setData]=useState<Notes>(()=>readData(db)),savedData=useRef(data);
 const unsaved=useRef({notes:false,progress:false});
 const [renderer,setRenderer]=useState<AtlasRenderer>();
 const [lens,setLens]=useState(false);
 const [look,setLook]=useState(()=>{
   let stored=null;
   try{stored=localStorage.getItem(lookKey)}catch{/* Private browsing may disable storage. */}
   return startingLook(new URL(location.href),stored);
 });
 const lookRef=useRef(look);
 const [immersive,setImmersive]=useState(initial.immersive&&!initial.study?.lesson);
 function changeLook(next:Look){
   setLook(next);lookRef.current=next;
   scene.current?.setLook(next);
   try{localStorage.setItem(lookKey,JSON.stringify(next))}catch{/* Still available this session. */}
 }
 const [pending,setPending]=useState(1),[loadError,setLoadError]=useState("");
 const [facing,setFacing]=useState("front"),[tags,setTags]=useState(true),[pan,setPan]=useState(false);
 const interaction=useRef({tags,pan});
 const [comparison,setComparison]=useState(()=>comparisonById(new URLSearchParams(location.search).get("compare")));
 const [modal,setModal]=useState<Modal>(()=>!study&&(comparison||new URLSearchParams(location.search).get("animals")==="1")?"animals":null);
 const [lab,setLab]=useState<string|null>(()=>modal||study?null:specimenFor(new URLSearchParams(location.search).get("dissect"))?.id??null);
 const [bench,setBench]=useState<BenchRoute|null>(()=>modal||course?null:readBench(new URLSearchParams(location.search)));
 // Opening a gallery link should not download and draw a whole human
 // behind the dialog. Once mounted, retain the user's camera and scene.
 const [entered,setEntered]=useState(modal!=="animals"&&!lab&&!hub&&!bench);
 if(!entered&&!modal&&!lab&&!hub&&!bench)setEntered(true);
 const lightMode=mode(look);
 useEffect(()=>{
   const original=savedSession.current;
   const url=linkForView(new URL(location.href),db,original?.view??view);
   if(study)url.searchParams.delete("wrist");
   if(modal==="animals"){
     if(comparison)url.searchParams.set("compare",comparison.id);
     else url.searchParams.set("animals","1");
   }
   if(lab)url.searchParams.set("dissect",lab);else url.searchParams.delete("dissect");
   writeBench(url,bench);
   writeLook(url,look);
   if(original?.immersive??immersive)url.searchParams.set("focus","1");else url.searchParams.delete("focus");
   writeStudy(url,study&&course?{...study,step:Math.max(0,course.ids.indexOf(view.selected))}:study);
   if(url.href!==location.href)window.history.replaceState(window.history.state,"",url);
 },[comparison,modal,lab,bench,db,view,immersive,look,study,course]);
 const [popup,setPopup]=useState<Popup>(()=>!modal&&!lab&&!bench&&!study&&new URLSearchParams(location.search).get("wrist")==="1"?"device":null);
 const [canUndo,setCanUndo]=useState(false);
 const [sheet,setSheet]=useState<Sheet>(()=>course&&matchMedia("(max-width: 800px)").matches?"right":null),[tab,setTab]=useState<InspectorTab>("overview");
 const [full,setFull]=useState(false),[toast,setToast]=useState(""),notifyTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const [answer,setAnswer]=useState(-1);
 const [motion,setMotion]=useState(false),[fingers,setFingers]=useState<FingerValues>(handPoses.open);
 const manual=useRef(handPoses.open);
 const articulated=!study&&(view.preset==="hand"||view.preset==="hand-left");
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
    if(returning.current){instance.restoreBookmark(returning.current);returning.current=undefined}
    instance.setFingers(manual.current);
    instance.labelsVisible(interaction.current.tags);instance.setPan(interaction.current.pan);
  }).catch(()=>{if(!cancelled){setPending(0);setLoadError("三维视图初始化失败，请重新载入。")}});
  return()=>{cancelled=true;scene.current?.dispose();scene.current=null};
  // A single renderer owns a single canvas. Small UI changes never recreate WebGL.
 },[db,focusClick,attempt,entered]);
 useEffect(()=>{
   const current=scene.current;
   if(!current)return;
   current.apply(view);
   if(returning.current){current.restoreBookmark(returning.current);returning.current=undefined}
 },[view]);
 useEffect(()=>{interaction.current.tags=tags;scene.current?.labelsVisible(tags)},[tags]);
 useEffect(()=>{interaction.current.pan=pan;scene.current?.setPan(pan)},[pan]);
 useEffect(()=>{
  const onFull=()=>setFull(document.fullscreenElement===root.current);
  const onStore=(event:StorageEvent)=>{
   if(event.key!==null&&event.key!==storageKey&&event.key!==progressKey)return;
   if(!unsaved.current.progress)setProgress(lastLesson());
   if(event.key!==progressKey&&!unsaved.current.notes){
    const updated=readData(db);savedData.current=updated;setData(updated);
   }
  };
  const outside=(e:PointerEvent)=>{
    const target=e.target as Element;
    if(!target.closest(".at-fly,.at-connect,.at-face,.at-tools"))setPopup(null);
  };
  document.addEventListener("fullscreenchange",onFull);window.addEventListener("storage",onStore);
  document.addEventListener("pointerdown",outside);
  return()=>{document.removeEventListener("fullscreenchange",onFull);window.removeEventListener("storage",onStore);document.removeEventListener("pointerdown",outside);if(notifyTimer.current)clearTimeout(notifyTimer.current)};
 },[db]);
 useEffect(()=>{
  if(course){
   root.current?.querySelector<HTMLElement>(".lc-class-title h1")?.focus({preventScroll:true});
   return;
  }
  if(!modal&&!hub){
   previousFocus.current?.focus({preventScroll:true});
   return;
  }
  const target=hub?modalRef.current:
    modalRef.current?.querySelector<HTMLElement>("input,button");
  target?.focus({preventScroll:true});
 },[modal,hub,course]);
 const selected=db.byId.get(view.selected)!;
 const species=speciesOptions.find(s=>s.id===view.species)!;
 function persist(value:Notes){
   savedData.current=value;setData(value);
   try{writeStudyNotes(localStorage,{data:value,progress});unsaved.current.notes=false}
   catch{unsaved.current.notes=true;notify("浏览器存储不可用，本次更改仅在当前页面保留")}
 }
 const applyStudy:ApplyStudy=(base,next)=>{
   if(unsaved.current.notes||unsaved.current.progress)throw Error("unsaved");
   commitStudy(localStorage,base,next);
   savedData.current=next.data;setData(next.data);setProgress(next.progress);
 };
 function showModal(next:Modal){
   previousFocus.current=document.activeElement as HTMLElement;
   if(next==="animals")setComparison(undefined);
   setSheet(null);setPopup(null);setModal(next);
 }
 function dissect(){
   const specimen=specimenFor(view.selected)??specimens.find(s=>view.preset!=="overview"&&view.ids.includes(s.id))??specimens[0];
   setSheet(null);setPopup(null);setLab(specimen.id);
 }
 function openBench(id=specimenFor(view.selected)?.id??assemblyOf(view.selected)?.id??"heart",method:BenchRoute["method"]="free"){
   setSheet(null);setPopup(null);setMotion(false);
   setBench(method==="free"?{id,method,held:true}:{id,method});
 }
 function togglePopup(next:Popup){setSheet(null);setPopup(p=>p===next?null:next)}
 function preset(id:string,keep=false){
   setMotion(false);bend(handPoses.open);
   setModal(null);
   change(db.preset(id,view.cameraId+1));setPan(false);setTab("overview");setSheet(null);
   if(!keep)setPopup(null);
 }
 function jump(id:string,nextTab:InspectorTab="overview"){
   setMotion(false);bend(handPoses.open);
   change(db.jump(id,viewRef.current));setTab(nextTab);setModal(null);setPopup(null);
   setSheet(nextTab==="note"&&matchMedia("(max-width:1060px)").matches?"right":null);
 }
 function undo(){
   const prev=history.current.pop();
   if(!prev){notify("没有可以撤销的操作");return}
   change({...prev,cameraId:view.cameraId+1},false);setPopup(null);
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
 // Give lessons their own undo stack. Keep a single renderer, but save
 // the model, controls and precise free-view orbit before fitting the lesson.
 function navigateStudy(next:StudyRoute|null,replace=false,fromHistory=false){
   if(!study&&next){
    previousFocus.current=document.activeElement as HTMLElement;
    setQuery("");
   }
   if(!fromHistory&&!replace){
    const url=writeStudy(new URL(location.href),next);
    if(url.href!==location.href)window.history.pushState(null,"",url);
   }
   setBench(null);setLab(null);setPopup(null);setModal(null);setToast("");setSheet(null);
   if(course&&(!next?.lesson||next.lesson!==course)){
    const step=Math.max(0,course.ids.indexOf(viewRef.current.selected));
    setProgress({id:course.id,step});
   }
   if(next?.lesson){
    const l=next.lesson;
    if(!course){
     savedSession.current={view:viewRef.current,undo:history.current,pose:returning.current??scene.current?.bookmark(),
      tags,pan,motion,fingers:manual.current,tab,immersive};
     returning.current=undefined;
    }
    history.current=[];setCanUndo(false);
    setImmersive(false);setMotion(false);bend(handPoses.open);
    setAnswer(-1);setPan(false);setTags(true);
    scene.current?.clearOrientation();
    setSheet(matchMedia("(max-width:800px)").matches?"right":null);
    change(lessonView(db,l,l.ids[next.step??0],viewRef.current.cameraId+1),false);
   }else if(course&&savedSession.current){
    const saved=savedSession.current;
    savedSession.current=null;
    history.current=saved.undo;returning.current=saved.pose;
    setTab(saved.tab);setImmersive(saved.immersive);setMotion(saved.motion);
    setPan(saved.pan);setTags(saved.tags);bend(saved.fingers);
    change({...saved.view,cameraId:viewRef.current.cameraId+1},false);
   }
   setStudy(next);
 }
 function openCenter(home:StudyHome,group=view.species==="human"?"all":view.species){
  navigateStudy({home,filter:{group,unread:false}});
 }
 function startLesson(l:Lesson,step=0){
  const filter=study?.home==="courses"&&(!hub||courseList(db,study.filter,data.completed,query).includes(l))?
   study.filter:{group:groupOf(l),unread:false};
  if(filter!==study?.filter)setQuery("");
  navigateStudy({home:"courses",lesson:l,filter,step});
 }
 function exitLesson(){navigateStudy(null)}
 function courseListPage(){
  if(study)navigateStudy({home:"courses",filter:study.filter});
 }
 function lessonStep(index:number){
   if(!course)return;
   change(lessonView(db,course,course.ids[index]??view.selected,view.cameraId+1));
   setSheet(null);setPopup(null);
 }
 const observationIndex=course?.ids.indexOf(view.selected)??-1;
 useEffect(()=>{
  if(!course||observationIndex<0)return;
  try{localStorage.setItem(progressKey,JSON.stringify({id:course.id,step:observationIndex}));unsaved.current.progress=false}
  catch{unsaved.current.progress=true}
 },[course,observationIndex]);
 useEffect(()=>{
  function back(){
   const next=readStudy(new URLSearchParams(location.search));
   if(next||study)navigateStudy(next,false,true);
  }
  window.addEventListener("popstate",back);
  return()=>window.removeEventListener("popstate",back);
 });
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
   const url=writeLook(linkForView(new URL(sitePath("/"),location.href),db,view,true),look,true);
   if(!navigator.clipboard){notify("当前浏览器不支持访问剪贴板");return}
   void navigator.clipboard.writeText(url.href).then(()=>notify("已复制当前结构的本机链接")).catch(()=>notify("当前浏览器限制剪贴板访问"));
 }
 function clip(axis:PlaneAxis,value=.5,reverse=false,record=true){
   change({...viewRef.current,clip:{axis,value,reverse}},record);
 }
 function toggleLayerSection(s:Section){
   const next=toggleLayer(view,s,db);
   if(next===view){notify("至少需要保留一个可见结构");return}
   change(next);
 }
 function keydown(e:KeyboardEvent){
  if(lab||bench||e.isComposing)return;
  if(e.key==="Escape"){
    if(hub){if(query&&hub==="courses")setQuery("");else exitLesson()}
    else if(modal)setModal(null);else if(popup)setPopup(null);else if(sheet)setSheet(null);else if(immersive)setImmersive(false);else if(bending)setMotion(false);else if(view.clip)change({...view,clip:null});else if(course)courseListPage();
    return;
  }
  if(modal||hub){
   if(e.key==="Tab"&&modalRef.current){
    const controls=modalRef.current.querySelectorAll<HTMLElement>("input,button:not(:disabled):not([hidden]),select,canvas[tabindex],a[href]");
    if(e.shiftKey&&document.activeElement===controls[0]){e.preventDefault();controls.item(controls.length-1)?.focus()}
    else if(!e.shiftKey&&document.activeElement===controls.item(controls.length-1)){e.preventDefault();controls[0]?.focus()}
   }
   return;
  }
  if((e.target as Element)?.closest("input,textarea,select,[contenteditable=true]"))return;
  const cmd=e.ctrlKey||e.metaKey,key=e.key.toLowerCase();
  if((cmd&&key==="k")||key==="/"){e.preventDefault();if(!course)showModal("search");return}
  if(cmd&&key==="z"){e.preventDefault();undo();return}
  if(cmd||e.altKey)return;
  if(key==="m"&&!course)toggleFocus();
  if(key==="r")reset();
  if(key==="i")isolatePart();
  if(key==="f"&&!course)focus();
  if(key==="+"||key==="=")scene.current?.zoom(1.2);
  if(key==="-")scene.current?.zoom(.83);
  if(key==="l")setTags(!tags);
  if(key==="?"&&!course)showModal("guide");
  if((e.target as Element)?.tagName==="CANVAS"&&key.startsWith("arrow")){
    e.preventDefault();scene.current?.rotate(key==="arrowleft"?-.12:key==="arrowright"?.12:0,key==="arrowup"?-.12:key==="arrowdown"?.12:0);
  }
 }
 useEffect(()=>{window.addEventListener("keydown",keydown);return()=>window.removeEventListener("keydown",keydown)});
 const nextCourse=course&&study?courseList(db,study.filter,data.completed,query,course)[0]:undefined;
 const clipSetting=view.clip;
 const {labels,axes}=orientation(view,selected);
 const titles={disk:"离线版",guide:"使用指南",search:"搜索图谱",library:"我的学习",courses:"学习课程",animals:"动物图鉴"};
 return <main className={"at-root"+(full?" expanded":"")+(immersive?" at-immersive":"")+(course?" at-classroom":"")} data-look={lightMode} ref={root}>
  {course?<ClassHeader lesson={course} exit={exitLesson} back={courseListPage} completed={data.completed.includes(course.id)}/>:!hub&&<header className="at-header">
    <button className="at-brand" onClick={()=>preset("overview")} aria-label="ANATOMIA 图谱首页"><Logo/><b>ANATOMIA</b></button>
    <nav aria-label="主导航">
      <button className="current" onClick={()=>setModal(null)}><Icon name="atlas"/>解剖图谱</button>
      <button onClick={()=>showModal("animals")}><Icon name="animal"/>动物图鉴</button>
      <button onClick={()=>openBench()} className="at-dissect at-bench-entry" title="在第一视角托起标本"><Icon name="lab"/>虚拟解剖</button>
      <button onClick={dissect} title="单独查看标本和切面"><Icon name="cut"/>切面精察</button>
      <button className="at-learn-entry" onClick={()=>openCenter("courses")}><Icon name="book"/>学习课程</button>
      <button onClick={()=>openCenter("library")}><Icon name="pin"/>我的学习</button>
    </nav>
    <div className="at-user-tools">
     {offlinePictures?<button type="button" className="at-pen at-disk" title="离线版 · 检查本地文件" aria-label="离线版" onClick={()=>showModal("disk")}>
         <Icon name="disk" size={17}/><span>离线版</span>
       </button>:<a className="at-pen" href={sitePath("/camera-color-pen")} title="打开红笔预览"><Icon name="pen" size={17}/><span>红笔</span></a>}
     <WristControl open={popup==="device"} toggle={()=>togglePopup("device")} close={()=>setPopup(null)} hand={()=>preset("hand",true)} onHand={view.preset==="hand"} scene={scene}/>
     <Tool icon="help" title="使用指南" action={()=>showModal("guide")}/>
    </div>
  </header>}
  <div className={"at-body"+(bending?" bending":"")+(course&&sheet==="right"?" lc-expanded":"")} hidden={!!hub}>
   {sheet&&!course&&<button aria-label="关闭侧栏" className="at-shade" onClick={()=>setSheet(null)}/>}
   {!study&&<aside className={"at-left"+(sheet==="left"?" sheet":"")} aria-label="图谱目录">
    <Navigator view={view} db={db} jump={jump} preset={preset} toggle={toggleLayerSection} close={()=>setSheet(null)} help={()=>showModal("guide")} openSearch={()=>showModal("search")}/>
   </aside>}
   <section className="at-stage" aria-label={course?"课堂模型":"图谱视图"}>
    <div className="at-vignette"/>
    <div className="at-canvas" ref={host}/>
    <div className="at-annotations" ref={overlay}/>
    <div className="at-stage-top">
      {course?<div className="at-crumb lc-where"><Icon name="locate" size={16}/><b>{labelFor(selected)}</b></div>:
      <div className="at-crumb"><button aria-label="展开目录" className="at-mob at-icon" onClick={()=>setSheet("left")}><Icon name="menu"/></button>
      <span>{species.name}</span><Icon name="right" size={13}/><b>{atlasTitle(view.preset)}</b></div>}
      <div className="at-inline">
       {!course&&<button className="at-face at-light-toggle" aria-label="光影设置" title="光影设置" aria-expanded={popup==="light"} onClick={()=>togglePopup("light")}><SunIcon/><span>{look.cinema?"电影":look.realistic?"写实":"图解"}</span></button>}
       <button className="at-face" onClick={()=>togglePopup("camera")} aria-expanded={popup==="camera"}><Icon name="cube" size={17}/>{labels[facing]}<Icon name="down" size={13}/></button>
       {!course&&<button className="at-face at-focus-toggle" aria-label={immersive?"退出沉浸观察":"沉浸观察"} title={(immersive?"退出沉浸观察":"沉浸观察")+" (M)"} onClick={toggleFocus}>
        {immersive?<><Icon name="collapse" size={16}/>退出</>:<svg width="17" height="17" viewBox="0 0 20 20" stroke="currentColor" fill="none" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M2 7V3h5M13 3h5v4M2 13v4h5M13 17h5v-4"/><circle cx="10" cy="10" r="3.2"/></svg>}
       </button>}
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
      {!course&&specimenFor(selected.id)&&view.preset!=="overview"&&!articulated&&!view.clip&&
       <button className="at-section-entry" onClick={()=>openBench(selected.id)}><Icon name="lab" size={15}/>解剖此标本</button>}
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
     <p className="at-hint">拖动旋转 <i/> 滚轮缩放 <i/> 双击近看</p>
    </div>
    <div className="at-mobile-selection"><button aria-expanded={course?sheet==="right":undefined} onClick={()=>setSheet(course&&sheet==="right"?null:"right")}><Icon name={course?"book":"cube"}/><b>{course?sheet==="right"?"收起任务":"学习任务":labelFor(selected)}</b><Icon name="right" size={14}/></button></div>
    {toast&&<div className="at-toast" role="status">{toast}</div>}
   </section>
   {!hub&&<aside className={"at-right"+(sheet==="right"?" sheet":"")+(bending?" bend-visible":"")} aria-label={course?"学习任务":bending?"手势控制":"所选结构"}>
    {bending?<FingerPanel left={view.preset==="hand-left"} values={fingers} change={bend} close={()=>setMotion(false)}
       switchSide={id=>{change(db.preset(id,view.cameraId+1));setTab("overview");setPopup(null)}}/>:
     course?<LessonPanel key={course.id} lesson={course} current={course.ids.indexOf(view.selected)} step={lessonStep} choose={chooseAnswer} answer={answer} next={()=>nextCourse?startLesson(nextCourse):courseListPage()}
      done={!nextCourse} close={()=>setSheet(null)} show={id=>db.byId.get(id)?.name??id}
      isolated={view.preset==="custom"} solo={isolatePart} restore={()=>lessonStep(-1)} selected={labelFor(selected)}/>:
     <Inspector db={db} view={view} part={selected} select={focusClick} data={data} toggleStar={toggleStar} note={note} tab={tab} changeTab={setTab}
       focus={focus} isolate={isolatePart} hide={()=>change(removePart(view,selected.id))} opacity={v=>change({...view,opacity:{...view.opacity,[selected.id]:v}},false)}
       close={()=>setSheet(null)} jump={jump} start={startLesson}/>}
    {!course&&!bending&&<button className="at-copy" onClick={copyLink}><Icon name="link" size={15}/>复制结构链接</button>}
   </aside>}
  </div>
  {!study&&<nav className="at-mobile-nav" aria-label="移动端主导航">
    <button onClick={()=>setSheet("left")}><Icon name="atlas"/>目录</button>
    <button onClick={()=>showModal("animals")} aria-label="动物图鉴"><Icon name="animal"/>动物</button>
    <button onClick={()=>openBench()} aria-label="虚拟解剖" className="at-dissect at-bench-entry"><Icon name="lab"/>解剖</button>
    <button onClick={dissect} aria-label="切面精察"><Icon name="cut"/>切面</button>
    <button onClick={()=>showModal("search")}><Icon name="search"/>搜索</button>
    <button onClick={()=>openCenter("courses")}><Icon name="book"/>课程</button>
    <button onClick={()=>openCenter("library")}><Icon name="pin"/>我的学习</button>
  </nav>}
  {hub&&study&&<div className="lc-dialog" tabIndex={-1} role="dialog" aria-modal="true" aria-label={titles[hub]} ref={modalRef}>
    <StudyCenter db={db} data={data} route={study} progress={progress} applyStudy={applyStudy} start={startLesson} query={query} search={setQuery}
    openExperiment={id=>openBench(id,"guided")} navigate={navigateStudy} exit={exitLesson} jump={(id,tab)=>{exitLesson();jump(id,tab)}}/>
  </div>}
  {lab&&<VirtualDissection specimen={specimenFor(lab)!} db={db} choose={setLab} close={()=>setLab(null)} initial={look}
     headerActions={<button className="ds-free" onClick={()=>openBench(lab)}><Icon name="lab" size={16}/>手持解剖</button>}/>}
  {bench&&<Workbench value={bench} switchMode={setBench} look={look} db={db} close={()=>setBench(null)} back={hub?"返回学习中心":lab?"返回单标本":"返回图谱"}/>}
  {modal&&<div className="at-curtain" onMouseDown={e=>{if(e.target===e.currentTarget)setModal(null)}}>
   <div role="dialog" aria-modal="true" aria-label={titles[modal]} ref={modalRef} className={"at-modal at-modal-"+modal}>
    <div className="at-modal-head"><h2>{titles[modal]}</h2><Tool icon="close" title="关闭" action={()=>setModal(null)}/></div>
    {modal==="disk"&&offlinePictures?<DiskPanel db={db} pictures={offlinePictures}/>:modal==="animals"?<Animals db={db} look={look} comparison={comparison} setComparison={setComparison}
      courses={animal=>openCenter("courses",animal)} open={preset} enter={(example,id)=>{
        if(!comparison)return;
        const next=fromStudy(db,comparison.id,example,id,view.cameraId+1);
        setMotion(false);bend(handPoses.open);setPan(false);setTab("overview");setSheet(null);setModal(null);setPopup(null);setTags(true);
        change(next);
      }}/>:modal==="search"?<Search db={db} jump={jump}/>:<Help/>}
   </div>
  </div>}
 </main>;
}
