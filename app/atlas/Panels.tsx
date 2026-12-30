import {useEffect,useRef,useState} from "react";
import {Catalog,assetRoot,type Part,type SceneView,type Section,sectionsFor,speciesOptions,layerState,imageUrl,labelFor,english} from "./catalog";
import {lessons,observation,related,sourceUrl,sourceName,animalSources,matchingLessons,type Lesson,type LessonFilter} from "./learning";
import {Icon,type Glyph} from "./Icon";

export type Notes={saved:string[];entries:Record<string,string>;completed:string[]};
export function Thumb({id,part=false,alt=""}:{id:string;part?:boolean;alt?:string}){
 // The atlas thumbnails are pre-rendered transparent WebPs, ready for offline use.
 // eslint-disable-next-line @next/next/no-img-element
 return <img className="at-thumb" draggable={false} alt={alt} src={imageUrl(part?"parts/"+id:id)}/>;
}
export function Tool({icon,title,pressed,disabled,action,text}:{icon:Glyph;title:string;pressed?:boolean;disabled?:boolean;action:()=>void;text?:string}){
 return <button title={title} className={"at-icon"+(pressed?" active":"")} aria-label={title} aria-pressed={pressed} disabled={disabled} onClick={action}><Icon name={icon} size={19}/>{text&&<span>{text}</span>}</button>;
}
type Common={db:Catalog;view:SceneView;jump:(id:string)=>void};
type Rail=Common&{preset:(id:string)=>void;toggle:(section:Section)=>void;openSearch:()=>void;close:()=>void;help:()=>void};
export function Navigator({db,view,preset,toggle,openSearch,close,help}:Rail){
 const [open,setOpen]=useState(false);
 const species=speciesOptions.find(p=>p.id===view.species)!;
 const groups=sectionsFor(species.id);
 const choice=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if(!open)return;
  function outside(e:PointerEvent){if(!choice.current?.contains(e.target as Node))setOpen(false)}
  function escape(e:KeyboardEvent){if(e.key==="Escape")setOpen(false)}
  document.addEventListener("pointerdown",outside);document.addEventListener("keydown",escape);
  return()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",escape)};
 },[open]);
 return <>
  <div className="at-mobile-title"><b>图谱目录</b><Tool icon="close" title="收起目录" action={close}/></div>
  <div className="at-searchbox"><button onClick={openSearch}><Icon name="search"/><span>搜索结构、器官</span><kbd>Ctrl K</kbd></button></div>
  <div className="at-choice" ref={choice}>
   <button className="at-choice-head" aria-label="切换物种" aria-expanded={open} onClick={()=>setOpen(!open)}>
    <span className="at-species-icon">{species.id==="human"?<Icon name="person" size={21}/>:<Thumb id={species.image}/>}</span>
    <b>{species.name}</b><small>切换物种</small><Icon name="down" size={16}/>
   </button>
   {open&&<div className="at-fly at-choices">{speciesOptions.map(s=>
    <button key={s.id} onClick={()=>{setOpen(false);preset(sectionsFor(s.id)[0].id)}}>
     <Thumb id={s.image}/><span>{s.name}<small>{s.en}</small></span>{s.id===species.id&&<Icon name="check"/>}
    </button>)}</div>}
  </div>
  <div className="at-eyebrow"><span>{view.species==="human"?"系统与部位":"可用模型"}</span><span>{groups.length}</span></div>
  <div className="at-layer-list at-scroll">
   {groups.map(s=>{
     const status=layerState(s,view,db),on=s.id===view.preset;
     const mixed=status==="partial";
     const solo=s.id==="overview"||view.species!=="human";
     const n=db.groups[s.id].length;
     return <div key={s.id} className={"at-layer"+(on?" current":"")}>
      <button className="at-layer-name" onClick={()=>preset(s.id)} aria-pressed={on} title={s.name+" · "+n+" 个结构"}>
       <Thumb id={s.image}/><span>{s.name}</span>
       {solo&&<Icon name={on?"check":"right"} size={16}/>}
      </button>
      {!solo&&<button className={"at-eye "+status} aria-label={(status==="visible"?"隐藏":"叠加")+s.name} title={(status==="visible"?"隐藏":mixed?"显示其余结构":"叠加到当前视图")+" · "+s.name} onClick={()=>toggle(s)}>
       <Icon name={status==="hidden"?"hidden":"eye"} size={17}/>{mixed&&<i/>}
      </button>}
     </div>;
   })}
  </div>
  <button className="at-footer-link" onClick={help}><Icon name="info" size={15}/>操作指南与模型来源</button>
 </>;
}
export function Search({db,jump}:{db:Catalog;jump:(id:string)=>void}){
 const [term,setTerm]=useState(""),[cursor,setCursor]=useState(0);
 const results=term.trim()?db.search(term):["heart","scaphoid-r","lung-r-upper","stomach","kidney-r","frontal-l","fish-bladder","frog-liver","bird-wing","rat-skull"].map(id=>db.byId.get(id)!);
 const list=useRef<HTMLDivElement>(null);
 useEffect(()=>{list.current?.children[cursor]?.scrollIntoView({block:"nearest"})},[cursor,term]);
 return <>
  <div className="at-field"><Icon name="search" size={20}/><input autoFocus value={term} placeholder="输入中文、英文或 FMA 编号" aria-label="搜索结构" onChange={e=>{setTerm(e.target.value);setCursor(0)}} onKeyDown={e=>{
    if(e.nativeEvent.isComposing)return;
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();setCursor(c=>Math.max(0,Math.min(c+(e.key==="ArrowDown"?1:-1),results.length-1)))}
    if(e.key==="Enter"&&results[cursor])jump(results[cursor].id);
  }}/>{term&&<Tool title="清空搜索" icon="close" action={()=>{setTerm("");setCursor(0)}}/>}</div>
  <p className="at-count">{term.trim()?"找到 "+results.length+" 个结构":"常用结构"}<small>↑ ↓ 选择　Enter 定位</small></p>
  <div className="at-results at-scroll" ref={list}>
   {results.map((p,i)=><button key={p.id} className={cursor===i?"here":""} onClick={()=>jump(p.id)} onMouseMove={()=>{if(cursor!==i)setCursor(i)}}>
    <Thumb id={p.id} part/><span>{labelFor(p)}<small>{english(p)}</small></span>
    <em>{speciesOptions.find(s=>s.id===p.species)?.name}</em><Icon name="right" size={15}/>
   </button>)}
   {!results.length&&<div className="at-empty">没有找到对应结构。可以试试“腕骨”“心室”或 “lung”。</div>}
  </div>
 </>;
}
export type InspectorTab="overview"|"list"|"note";
type Detail=Common&{part:Part;data:Notes;toggleStar:()=>void;note:(text:string)=>void;focus:()=>void;isolate:()=>void;hide:()=>void;opacity:(value:number)=>void;close:()=>void;tab:InspectorTab;changeTab:(t:InspectorTab)=>void;start:(l:Lesson)=>void;select:(id:string)=>void};
export function Inspector({db,view,part:p,data,toggleStar,note,focus,isolate,hide,opacity,close,tab,changeTab,start,jump,select}:Detail){
 const saved=data.saved.includes(p.id),text=data.entries[p.id]??"";
 const lesson=lessons.find(l=>l.ids.includes(p.id))??lessons.find(l=>l.section===db.section(p));
 const [filter,setFilter]=useState("");
 const list=filter?db.search(filter,view.species).filter(item=>view.ids.includes(item.id)):view.ids.map(id=>db.byId.get(id)!);
 const adjacent=related(p,db),thumb=p.id==="heart"?"heart":undefined;
 return <>
  <div className="at-side-top"><span><Icon name="cube" size={17}/>结构详情</span>
    <button className={"at-icon at-pin"+(saved?" saved":"")} aria-pressed={saved} title={saved?"取消收藏":"收藏结构"} aria-label={saved?"取消收藏":"收藏结构"} onClick={toggleStar}><Icon name="pin" size={18} fill={saved}/></button>
    <button className="at-icon at-mob" aria-label="收起详情" onClick={close}><Icon name="close"/></button>
  </div>
  <div className="at-tabs" role="group" aria-label="详情面板">
    {([["overview","概览"],["list","结构"],["note","笔记"]] as const).map(([id,zh])=><button key={id} onClick={()=>{changeTab(id);setFilter("")}} className={tab===id?"under":""} aria-pressed={tab===id}>{zh}{id==="note"&&text.trim()&&<i/>}</button>)}
  </div>
  {tab==="list"?<>
    <label className="at-filter"><Icon name="search" size={16}/><input value={filter} aria-label="在已显示的结构中搜索" onChange={e=>setFilter(e.target.value)} placeholder={"筛选已显示的 "+view.ids.length+" 项"}/></label>
    <div className="at-part-list at-scroll">
    {list.map(item=><div className={p.id===item.id?"chosen":""} key={item.id}>
      <button onClick={()=>select(item.id)}><i style={{background:item.color}}/>{labelFor(item)}</button><Tool icon="locate" title={"定位"+item.name} action={()=>jump(item.id)}/>
    </div>)}
    {!list.length&&<div className="at-empty">当前视图没有匹配项</div>}
    </div>
  </>:<div className="at-detail at-scroll" key={p.id}>
   <div className="at-part-title">
    <div><h2>{labelFor(p)}</h2><p>{english(p)}</p></div>
    <div className="at-part-preview" title={p.id==="heart"?"心脏组合模型":p.name}><Thumb id={thumb??p.id} part={!thumb} alt={p.name}/></div>
   </div>
   {tab==="note"?<div className="at-note-form">
     <h3>观察笔记</h3>
     <textarea className="at-note" placeholder="记录这个结构的位置、形态或还想弄清的问题…" value={text} onChange={e=>note(e.target.value)} maxLength={3000} aria-label="观察笔记"/>
     <div><span>仅保存在此浏览器</span><span>{text.length} / 3000</span></div>
   </div>:<>
    <div className="at-actions">
      <Tool icon="locate" title="定位所选结构" text="定位" action={focus}/>
      <Tool icon="cube" title="单独查看" text="单独查看" action={isolate}/>
      <Tool icon="hidden" title="隐藏所选结构" text="隐藏" action={hide} disabled={view.ids.length<2}/>
    </div>
    <div className="at-opacity"><label htmlFor="at-alpha">不透明度</label><output>{Math.round((view.opacity[p.id]??1)*100)}%</output></div>
    <input id="at-alpha" className="at-range" min={10} max={100} step={5} type="range" value={Math.round((view.opacity[p.id]??1)*100)} onChange={e=>opacity(Number(e.target.value)/100)}/>
    <div className="at-rule"/>
    <h3>观察要点</h3><p className="at-description">{observation(p)}</p>
    {p.id==="liver"&&<p className="at-caption">写实近景会根据模型分块拟合连续的肝脏外表。切换到图解可查看原始分块。</p>}
    {p.file==="rat-study"&&<p className="at-caption">CT 扫描教学分区，融合处边界近似。后足和尾部不完整。</p>}
    {p.source==="illustration"&&<p className="at-caption">{p.id==="heart"?"心室肌壁为教学补绘，心腔与部分血管来自 BodyParts3D。":"此处显示教学示意模型，形状和比例经过简化。"}</p>}
    {adjacent.length>0&&<><h3>关联结构</h3><div className="at-related">{adjacent.map(a=><button key={a.id} onClick={()=>jump(a.id)}>{labelFor(a)}<Icon name="right" size={12}/></button>)}</div></>}
    {lesson&&<button className="at-study-link" onClick={()=>start(lesson)}><Icon name="book" size={20}/><span><small>相关课程</small><b>{lesson.name}</b></span><Icon name="right" size={16}/></button>}
    <p className="at-caption">{p.source==="nih"?"NIH 3D · CC BY":p.source==="bp3d"?"BodyParts3D · CC BY 4.0"+(p.fma?" · "+p.fma:""):"ANATOMIA · 教学示意"}</p>
   </>}
  </div>}
 </>;
}
export function Lessons({data,start,filter}:{data:Notes;start:(lesson:Lesson,filter:LessonFilter)=>void;filter:LessonFilter}){
 const [group,setGroup]=useState(filter.group);
 const [unread,setUnread]=useState(filter.unread);
 const filtered=matchingLessons({group,unread},data.completed);
 return <>
  <div className="at-progress-heading"><div className="at-course-filter">
    {[["all","全部"],["human","人体"],["fish","鲤鱼"],["frog","青蛙"],["bird","家鸽"],["rat","大鼠"],["locust","蝗虫"],["worm","蚯蚓"]].map(([key,caption])=><button key={key} aria-pressed={group===key} onClick={()=>setGroup(key)}>{caption}</button>)}
  </div><span>已完成 {lessons.filter(l=>data.completed.includes(l.id)).length} / {lessons.length}</span></div>
  <label className="at-unread"><input type="checkbox" checked={unread} onChange={e=>setUnread(e.target.checked)}/>只看未完成的课程</label>
  <div className="at-course-scroll at-scroll">
  {!filtered.length&&<p className="at-empty">这个分类的课程已经完成。取消筛选即可复习。</p>}
  <div className="at-courses">{filtered.map(l=><button className="at-course" key={l.id} onClick={()=>start(l,{group,unread})}>
    <Thumb id={l.image}/><div><span>第 {String(lessons.indexOf(l)+1).padStart(2,"0")} 课　{l.level}</span><b>{l.name}</b><small>{l.topic}</small></div>
    <Icon name={data.completed.includes(l.id)?"check":"right"} size={17}/>
  </button>)}</div>
 </div></>;
}
type LessonPanelProps={
 lesson:Lesson;current:number;step:(index:number)=>void;answer:number;choose:(n:number)=>void;
 next:()=>void;exit:()=>void;done:boolean;show:(id:string)=>string;
 isolated:boolean;solo:()=>void;restore:()=>void;selected:string;
};
export function LessonPanel({lesson,current,step,answer,choose,next,exit,done,show,isolated,solo,restore,selected}:LessonPanelProps){
 const correct=answer===lesson.answer;
 return <div className="at-lesson at-scroll">
  <div className="at-fly-title"><span><Icon name="book"/>学习任务</span><Tool icon="close" title="退出课程" action={exit}/></div>
  <h2>{lesson.name}</h2><p className="at-description">{lesson.note}</p>
  <h3>在模型中定位</h3><div className="at-steps">
  {lesson.ids.map((id,i)=><button key={id} aria-pressed={current===i} onClick={()=>step(i)}><i>{i+1}</i>{show(id)}<Icon name="locate" size={15}/></button>)}</div>
  <button className="at-secondary at-study-solo" onClick={isolated?restore:solo}>
    <Icon name={isolated?"reset":"cube"} size={16}/>{isolated?"恢复课程视图":"单独查看"+selected}
  </button>
  <div className="at-rule"/><h3>随堂练习</h3><p>{lesson.title}</p>
  <div className="at-answers">{lesson.options.map((o,i)=><button key={o} disabled={correct} className={answer===i?(correct?"ok":"wrong"):""} onClick={()=>choose(i)}><b>{"ABC"[i]}</b>{o}</button>)}</div>
  {answer!==-1&&<div className="at-answer" role="status">{correct?"答对了。"+lesson.why:"再观察一下模型，换一个选项试试。"}</div>}
  {correct&&<button className="at-primary" onClick={next}>{done?"返回课程":"下一课"}<Icon name="arrow"/></button>}
  <a href={sourceUrl(lesson.ref)} target="_blank" rel="noreferrer" className="at-ref">参考阅读 · {sourceName(lesson.ref)} <Icon name="link" size={14}/></a>
 </div>;
}
export function Library({db,data,jump}:{db:Catalog;data:Notes;jump:(id:string,tab:InspectorTab)=>void}){
 const [mode,setMode]=useState<"saved"|"notes">(data.saved.length?"saved":Object.keys(data.entries).length?"notes":"saved");
 const rows=(mode==="saved"?data.saved:Object.keys(data.entries)).map(id=>db.byId.get(id)).filter((p):p is Part=>!!p);
 return <>
  <div className="at-tabs"><button className={mode==="saved"?"under":""} onClick={()=>setMode("saved")}>我的收藏 · {data.saved.length}</button>
   <button className={mode==="notes"?"under":""} onClick={()=>setMode("notes")}>观察笔记 · {Object.keys(data.entries).length}</button></div>
  <div className="at-results at-scroll">
   {rows.map(p=><button key={p.id} onClick={()=>jump(p.id,mode==="notes"?"note":"overview")}><Thumb part id={p.id}/><span>{labelFor(p)}<small>{mode==="notes"?data.entries[p.id]:english(p)}</small></span><Icon name="right"/></button>)}
   {!rows.length&&<div className="at-empty">{mode==="saved"?"选中模型后，点详情右上方的书签即可收藏。":"选中感兴趣的结构，在“笔记”中写下观察结果。"}</div>}
  </div>
 </>;
}
export function Help(){
 return <div className="at-help at-scroll">
   <h3>操作三维图谱</h3>
   <p>拖动旋转，滚轮或双指缩放。鼠标右键拖动或在工具条选择平移。点击模型或标注查看详情，双击表面可围绕该点放大旋转。点目录中的名称切换部位，点眼睛叠加或收起图层。</p>
   <p>按 <kbd>Ctrl K</kbd> 搜索中英文结构，<kbd>F</kbd> 定位，<kbd>I</kbd> 单独查看，<kbd>R</kbd> 复位，<kbd>Ctrl Z</kbd> 撤销图层更改。按 <kbd>Esc</kbd> 关闭面板。</p>
   <h3>观察材质和轮廓</h3>
   <p>点右上角的太阳图标，在写实或电影模式里可切换透视和平行投影。开启「单色模型」，拖动光源方向，观察表面起伏。细小起伏、纹理、光泽和眼部反光均为教学模拟。按 <kbd>M</kbd> 进入或退出沉浸观察，按 <kbd>L</kbd> 切换标注。</p>
   <p>浏览器无法启动 WebGL 2 时，图谱自动改用本机处理器。转动和缩放时保持画布分辨率，停稳后补上接触阴影。操作卡顿时，可在光影设置里点“重试显卡加速”。透明结构重叠时可用“单独查看”。</p>
   <h3>用 XIAO 带动模型</h3>
   <p>电脑端 Chrome 或 Edge 可连接 XIAO nRF52840 Sense Plus。先在“手腕控制”中连接，保持静止完成校准，再确认起始姿势。单块板只能驱动相对转角，不推断手指动作和移动距离。</p>
   <h3>模型与资料</h3>
   <p>所有结构用于学习，部分系统只展示部分器官。图谱的颜色、透明度与剖面为教学表达。未作临床验证，不能用于诊断、测量或操作指导。</p>
   <p><a href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html" target="_blank" rel="noreferrer">BodyParts3D</a>, © The Database Center for Life Science licensed under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC Attribution 4.0 International</a>. 使用 4.0 版模型，重新分组、旋转、着色并烘焙明暗。肺叶外表和心室肌壁是教学补绘。</p>
   <p><a href="https://3d.nih.gov/entries/3DPX-000268" target="_blank" rel="noreferrer">Frog Dissection Kit</a> · Meghan McCarthy 与 <a href="https://3d.nih.gov/entries/3DPX-000361" target="_blank" rel="noreferrer">Rat Skeleton</a> · rednasnai，均来自 NIH 3D，CC BY。调整了方向、光照和颜色。大鼠保留原扫描并按表面分区，融合处的边界为教学近似。</p>
   <p>鲤鱼、成蛙、家鸽、蝗虫和陆正蚓的分部位模型是独立制作的教学示意，数量和比例经过简化。成蛙示意与 NIH 打印套件分开呈现。</p>
   <p>动物解剖参考资料包括{animalSources.map((s,i)=><span key={s.url}>{i>0?"、":""}<a href={s.url} target="_blank" rel="noreferrer">{s.name}</a></span>)}。</p>
   <p>课程按基础和进阶主题编排，未绑定特定教材。参考 <a href="https://openstax.org/details/books/anatomy-and-physiology-2e" target="_blank" rel="noreferrer">OpenStax Anatomy and Physiology 2e</a>。<a href={assetRoot+"/sources.json"} target="_blank" rel="noreferrer">查看模型来源对照表</a></p>
   <p>收藏、笔记和完成状态仅保存在本机当前浏览器。请不要在笔记里填写个人健康信息。</p>
 </div>
}
