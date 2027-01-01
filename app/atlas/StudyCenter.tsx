import {useEffect,useRef,useState,useSyncExternalStore} from "react";
import {eyeReviewDone,subscribeReview} from "./porcine/labState";
import {english,labelFor,type Catalog,type Part} from "./catalog";
import {Icon,Logo} from "./Icon";
import {Thumb,type InspectorTab,type Notes} from "./Panels";
import {lessons,sourceName,sourceUrl,type Lesson} from "./learning";
import {courseList,groups,groupOf,numberOf,type Progress,type StudyRoute} from "./studyRoute";
import {assemblies} from "./porcine/assemblyCatalog";
import {specimens} from "./dissection";
import {StudyBackup} from "./StudyBackup";
import type {ApplyStudy} from "./studyFile";

type Start=(lesson:Lesson,step?:number)=>void;
type CenterProps={
 db:Catalog;data:Notes;route:StudyRoute;progress:Progress|null;applyStudy:ApplyStudy;
 navigate:(route:StudyRoute,replace?:boolean)=>void;exit:()=>void;start:Start;
 jump:(id:string,tab:InspectorTab)=>void;
 query:string;search:(text:string)=>void;openExperiment:(id:string)=>void;
};
function Courses({rows,completed,progress,start}:{rows:Lesson[];completed:string[];progress:Progress|null;start:Start}){
 return <div className="lc-cards">{rows.map(lesson=>{
  const done=completed.includes(lesson.id);
  const resume=progress?.id===lesson.id&&!done?progress:null;
  const species=groupOf(lesson);
  return <button className="at-course" key={lesson.id} onClick={()=>start(lesson,resume?.step)}>
    <span className="lc-figure" data-system={lesson.image}><Thumb id={lesson.image}/></span>
    <span className="lc-lesson-copy">
     <span className="lc-meta"><span>第 {numberOf(lesson)} 课</span><i/>{groups.find(g=>g.id===species)?.name}<i/>{lesson.level}</span>
     <b>{lesson.name}</b>
     <span className="lc-sub">{done?<em><Icon name="check" size={14}/>已完成</em>:resume?<em className="lc-continuing">学习中</em>:lesson.topic}</span>
    </span>
    <Icon name="right" size={16}/>
  </button>
 })}</div>;
}

function Featured({lesson,step,start,finished}:{lesson:Lesson;step?:number;start:Start;finished:boolean}){
 const continuing=step!==undefined&&!finished;
 return <section className="lc-feature" aria-label={continuing?"上次学习":"精选课程"}>
  <div className="lc-feature-text">
   <span><Icon name="book" size={17}/>{finished?"课程回顾":continuing?"上次学到":"精选课程"}<i/>第 {numberOf(lesson)} 课</span>
   <h1>{lesson.name}</h1>
   <p><span>{lesson.topic}</span><i/>{lesson.ids.length} 个观察点<i/>1 道随堂练习</p>
   <button onClick={()=>start(lesson,finished?0:step)}>{finished?"再学一次":continuing?"继续学习":"开始学习"}<Icon name="arrow" size={17}/></button>
  </div>
  <div className="lc-specimen" aria-hidden="true">
   <svg viewBox="0 0 320 320" fill="none">
    <g stroke="currentColor"><circle cx="160" cy="160" r="111"/><circle cx="160" cy="160" r="136" strokeDasharray="1 6" strokeWidth="5"/>
      <circle cx="160" cy="160" r="151"/><path d="M160 2v27m0 262v27M2 160h27m262 0h27"/></g>
    <g fill="currentColor"><circle cx="49" cy="160" r="4"/><circle cx="238.5" cy="81.5" r="4"/></g>
   </svg>
   <Thumb id={lesson.image}/>
  </div>
 </section>;
}

function ProgressCard({data,library,go}:{data:Notes;library:boolean;go:()=>void}){
 const count=data.completed.length,total=lessons.length;
 const percent=Math.round(100*count/total);
 return <section className="lc-progress" aria-label="课程进度">
   <div className="lc-progress-main">
    <div className="lc-ring" aria-hidden="true"><svg viewBox="0 0 90 90" fill="none" strokeWidth="7"><circle cx="45" cy="45" r="40" stroke="#e8ebf8"/>
     <circle cx="45" cy="45" r="40" stroke="currentColor" transform="rotate(-90 45 45)" pathLength="100" strokeDasharray={percent+" 100"} strokeLinecap={count?"round":"butt"}/></svg>
     <b>{percent}%</b>
    </div>
    <div><h2>学习进度</h2><p>已完成 <b>{count}</b> / {total} 课</p></div>
   </div>
   <button onClick={go} aria-label={library?"浏览课程目录":"查看学习记录"}><span><Icon name="pin" size={16}/>{data.saved.length} 项收藏</span><span><Icon name="notes" size={16}/>{Object.keys(data.entries).length} 篇笔记</span>
    {library?<span>选课<Icon name="right" size={14}/></span>:<Icon name="right" size={16}/>}</button>
 </section>;
}

function Records({data,db,start,jump,progress,applyStudy,onCourses}:Pick<CenterProps,"data"|"db"|"start"|"jump"|"progress"|"applyStudy">&{onCourses:()=>void}){
 const finished=data.completed.flatMap(id=>lessons.find(l=>l.id===id)??[]);
 const notes=Object.keys(data.entries);
 const [tab,setTab]=useState<"done"|"saved"|"notes">(finished.length?"done":data.saved.length?"saved":notes.length?"notes":"done");
 const rows=(tab==="saved"?data.saved:notes).map(id=>db.byId.get(id)).filter((p):p is Part=>!!p);
 return <section className="lc-records">
  <StudyBackup data={data} db={db} progress={progress} apply={(base,next)=>{
   applyStudy(base,next);
   if(next.data.completed.length>base.data.completed.length)setTab("done");
   else if(next.data.saved.length>base.data.saved.length)setTab("saved");
   else if(Object.entries(next.data.entries).some(([id,text])=>text!==base.data.entries[id]))setTab("notes");
  }}/>
  <div className="lc-filter">
   <button aria-pressed={tab==="done"} onClick={()=>setTab("done")}>已完成 · {finished.length}</button>
   <button aria-pressed={tab==="saved"} onClick={()=>setTab("saved")}>我的收藏 · {data.saved.length}</button>
   <button aria-pressed={tab==="notes"} onClick={()=>setTab("notes")}>观察笔记 · {notes.length}</button>
  </div>
  {tab==="done"?finished.length?<Courses rows={finished} completed={data.completed} progress={null} start={start}/>:
   <div className="lc-empty"><Icon name="book" size={26}/><b>还没有完成的课程</b><p>答对随堂练习后，课程会出现在这里。</p><button onClick={onCourses}>浏览课程<Icon name="arrow"/></button></div>:
   rows.length?<div className="lc-entries">{rows.map(p=><button key={p.id} onClick={()=>jump(p.id,tab==="notes"?"note":"overview")}>
    <Thumb part id={p.id}/><span><b>{labelFor(p)}</b><small>{tab==="notes"?data.entries[p.id]:english(p)}</small></span><span>在图谱中查看<Icon name="right" size={15}/></span>
   </button>)}</div>:<div className="lc-empty"><Icon name={tab==="saved"?"pin":"notes"} size={26}/><b>{tab==="saved"?"还没有收藏":"还没有笔记"}</b>
    <p>{tab==="saved"?"在图谱中选中结构，点击详情旁的书签即可收藏。":"在图谱中选中结构，打开「笔记」写下观察结果。"}</p></div>}
 </section>;
}

function practiceCatalog(db:Catalog,query:string){
 const term=query.trim().toLowerCase();
 const cards=[
  ...assemblies.map(group=>({id:group.id,title:group.title,kind:"组合标本",detail:group.scope,thumb:group.thumb,part:false})),
  ...specimens.map(s=>{
   const item=db.byId.get(s.id);
   const title=s.title??(item?labelFor(item):s.id);
   return {id:s.id,title,kind:"切分标本",detail:s.material,thumb:s.id,part:true}
  }),
  {id:"pig-eye",title:"猪眼",kind:"分层观察",detail:"晶状体、玻璃体与眼底",thumb:"",part:false}
 ];
 return cards.filter(c=>[c.title,c.kind,c.detail,c.id,db.byId.get(c.id)?.en].some(t=>t?.toLowerCase().includes(term)));
}
export function StudyCenter({db,data,route,progress,applyStudy,navigate,start,jump,exit,query,search,openExperiment}:CenterProps){
 const {home,filter}=route;
 const [practicing,practice]=useState(false);
 const [practiceQuery,findLab]=useState("");
 const labs=practicing?practiceCatalog(db,practiceQuery):[];
 const reviewed=useSyncExternalStore(subscribeReview,eyeReviewDone,()=>false);
 const library=home==="library";
 const body=useRef<HTMLDivElement>(null);
 useEffect(()=>{body.current?.scrollTo(0,0)},[home]);
 const rows=courseList(db,filter,data.completed,query);
 const recent=lessons.find(l=>l.id===progress?.id);
 const featured=library?lessons:courseList(db,{...filter,unread:false},[],"");
 const resume=recent&&featured.includes(recent)&&!data.completed.includes(recent.id)?recent:undefined;
 const suggested=featured.find(l=>l.id==="blood"&&!data.completed.includes(l.id))??featured.find(l=>!data.completed.includes(l.id));
 const feature=resume??(library?recent:undefined)??suggested??featured[0]??lessons[0];
 const courses=()=>{practice(false);navigate({...route,home:"courses"})};
 const records=()=>navigate({...route,home:"library"});
 const setFilter=(patch:Partial<typeof filter>)=>navigate({...route,filter:{...filter,...patch}},true);
 return <div className="lc-center" onKeyDown={event=>{
  if(practicing&&!library&&event.key==="Escape"&&!event.nativeEvent.isComposing){
   event.preventDefault();event.stopPropagation();
   if(practiceQuery)findLab("");else practice(false);
  }
 }}>
  <header className="lc-top">
   <div className="lc-width">
    <div className="lc-brand"><Logo/><b>ANATOMIA</b><span>学习中心</span></div>
    <nav aria-label="学习区导航">
     <button aria-current={library?undefined:"page"} onClick={courses}><Icon name="book"/>学习课程</button>
     <button aria-current={library?"page":undefined} onClick={records}><Icon name="pin"/>我的学习</button>
    </nav>
    <button className="lc-return" aria-label="关闭" title="返回图谱" onClick={exit}><Icon name="left" size={16}/>返回图谱</button>
   </div>
  </header>
  <div className="lc-scroll" ref={body}>
   <div className="lc-width">
    <div className="lc-overview">
     <Featured lesson={feature} step={feature===resume?progress?.step:undefined} start={start} finished={data.completed.includes(feature.id)}/>
     <ProgressCard data={data} library={library} go={library?courses:records}/>
    </div>
    {library?<Records data={data} db={db} start={start} jump={jump} progress={progress} applyStudy={applyStudy} onCourses={courses}/>:<section>
     <div className="lc-list-head">
      <h2>{practicing?"标本练习":"课程目录"} <span aria-live="polite">{practicing?labs.length+" 项":rows.length+" 课"}</span></h2>
      <div className="lc-search"><Icon name="search" size={17}/><input type="search" placeholder={practicing?"搜索标本或组织":"搜索课程、结构或主题"} aria-label={practicing?"搜索练习":"搜索课程"} value={practicing?practiceQuery:query} onChange={e=>(practicing?findLab:search)(e.target.value)}/></div>
     </div>
     <div className="lc-filter-row">
      <div className="at-course-filter lc-filter" role="group" aria-label="课程分类">
       {groups.map(g=><button key={g.id} aria-pressed={!practicing&&filter.group===g.id} onClick={()=>{practice(false);setFilter({group:g.id})}}>{g.name}</button>)}
       <button className="lc-practice-toggle" aria-pressed={practicing} onClick={()=>practice(true)}><Icon name="lab" size={15}/>标本练习</button>
      </div>
      {!practicing&&<label><input type="checkbox" checked={filter.unread} onChange={e=>setFilter({unread:e.target.checked})}/>只看未完成</label>}
     </div>
     {practicing?(labs.length?<div className="lc-cards">
      {labs.map(l=><button className="at-course lc-exercise" key={l.id} onClick={()=>openExperiment(l.id)}>
        <span className="lc-figure">{l.thumb?<Thumb id={l.thumb} part={l.part}/>:<Icon name="eye" size={33}/>}</span>
        <span className="lc-lesson-copy">
         <span className="lc-meta"><span>{l.kind}</span><i/>{l.id==="pig-eye"?"5 个任务 · 2 道练习":"2 个任务"}</span>
         <b>{l.title}</b>
         <span className="lc-sub">{reviewed&&l.id==="pig-eye"?<em><Icon name="check" size={14}/>已完成实验复习</em>:l.detail}</span>
        </span>
        <Icon name="right" size={16}/>
      </button>)}
     </div>:<div className="lc-empty"><Icon name="search" size={26}/><b>没有匹配的标本</b>
       <button onClick={()=>findLab("")}>查看全部练习<Icon name="arrow"/></button></div>):
     rows.length?<Courses rows={rows} completed={data.completed} progress={progress} start={start}/>:
      <div className="lc-empty"><Icon name={query?"search":"check"} size={26}/><b>{query?"没有匹配的课程":"这个分类的课程已全部完成"}</b>
       <button onClick={()=>{search("");setFilter({group:"all",unread:false})}}>查看全部课程<Icon name="arrow"/></button></div>}
    </section>}
   </div>
  </div>
 </div>;
}

export function ClassHeader({lesson,back,exit,completed}:{lesson:Lesson;back:()=>void;exit:()=>void;completed:boolean}){
 return <header className="lc-class-header">
  <button className="lc-back" onClick={back} aria-label="课程目录"><Icon name="left" size={17}/><span>课程目录</span></button>
  <div className="lc-class-title"><span><Icon name="book" size={17}/>学习模式</span><small>第 {numberOf(lesson)} 课</small><h1 tabIndex={-1}>{lesson.name}</h1></div>
  {completed&&<span className="lc-status"><Icon name="check" size={15}/>已完成</span>}
  <button className="lc-return" onClick={exit} title="返回自由图谱"><Icon name="atlas" size={16}/>退出课程</button>
 </header>
}

type LessonPanelProps={
 lesson:Lesson;current:number;step:(index:number)=>void;answer:number;choose:(n:number)=>void;
 next:()=>void;close:()=>void;done:boolean;show:(id:string)=>string;
 isolated:boolean;solo:()=>void;restore:()=>void;selected:string;
};
export function LessonPanel({lesson,current,step,answer,choose,next,close,done,show,isolated,solo,restore,selected}:LessonPanelProps){
 const correct=answer===lesson.answer;
 const feedback=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if(answer!==-1)feedback.current?.scrollIntoView({block:"nearest"});
 },[answer]);
 return <div className="at-lesson lc-tasks">
  <div className="lc-task-head"><h2><Icon name="book" size={19}/>学习任务</h2><button aria-label="收起学习任务" onClick={close}><Icon name="down"/></button></div>
  <div className="lc-task-body at-scroll">
   <section>
    <div className="lc-line"><h3><i>1</i>观察模型</h3><small>{current<0?"自由观察":(current+1)+" / "+lesson.ids.length}</small></div>
    <p>{lesson.note}</p>
    <div className="at-steps" role="group" aria-label="定位观察点">{lesson.ids.map((id,i)=>
     <button key={id} aria-pressed={current===i} onClick={()=>step(i)}><i>{i+1}</i>{show(id)}<Icon name="locate" size={15}/></button>)}</div>
    <button className="at-study-solo" onClick={isolated?restore:solo}><Icon name={isolated?"reset":"cube"} size={16}/>{isolated?"恢复课程视图":"单独查看"+selected}</button>
   </section>
   <section className="lc-quiz">
    <div className="lc-line"><h3><i>2</i>随堂练习</h3>{correct&&<small>已完成</small>}</div>
    <p>{lesson.title}</p>
    <div className="at-answers">{lesson.options.map((o,i)=><button key={o} disabled={correct} className={answer===i?(correct?"ok":"wrong"):""} onClick={()=>choose(i)}><b>{"ABC"[i]}</b>{o}{answer===i&&<Icon name={correct?"check":"close"} size={16}/>}</button>)}</div>
    <div ref={feedback}>{answer!==-1&&<div className="at-answer" role="status">{correct?"答对了。"+lesson.why:"再观察一下模型，换一个选项试试。"}</div>}
    {correct&&<button className="lc-next" onClick={next}>{done?"返回课程":"下一课"}<Icon name="arrow"/></button>}</div>
    <a href={sourceUrl(lesson.ref)} target="_blank" rel="noreferrer" className="at-ref">参考阅读 · {sourceName(lesson.ref)} <Icon name="link" size={14}/></a>
   </section>
  </div>
 </div>;
}
