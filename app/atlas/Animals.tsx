import {useEffect,useRef,useState} from "react";
import {imageUrl,labelFor,sectionsFor,type Catalog} from "./catalog";
import {compareView,pairs,specimens,type Pair,type Example} from "./comparisons";
import {lessons} from "./learning";
import {Icon} from "./Icon";
import type {Look} from "./appearance";
import type {AtlasScene} from "./Scene";

type Shared={
 look:Look;
 db:Catalog;
 enter:(example:Example,id:string)=>void;
};
type Props=Shared&{
 open:(section:string)=>void;
 courses:(animal:string)=>void;
 comparison?:Pair;
 setComparison:(next?:Pair)=>void;
};
export function Animals({db,look,open,enter,courses,comparison,setComparison}:Props){
 const [tags,setTags]=useState(true);
 const scroll=useRef<HTMLDivElement>(null);
 const choose=(pair?:Pair)=>{setComparison(pair);scroll.current?.scrollTo({top:0})};
 return <>
   <div className="at-animal-tabs" role="group" aria-label="选择观察主题">
    <button aria-pressed={!comparison} onClick={()=>choose()}>全部动物</button>
    <span>同屏比较</span>
    {pairs.map(p=><button key={p.id} aria-pressed={comparison===p} onClick={()=>choose(p)}>{p.topic}</button>)}
   </div>
   <div className="at-animals-scroll at-scroll" ref={scroll}>
    {!comparison?<div className="at-specimens">{specimens.map(card=>{
      const groups=sectionsFor(card.kind);
      const count=lessons.filter(l=>groups.some(g=>g.id===l.section)).length;
      return <article key={card.kind} className={"at-specimen at-specimen-"+card.kind}>
       <button className="at-specimen-main" onClick={()=>open(card.section)} aria-label={"查看"+card.name+"模型"}>
         <span className="at-specimen-art">
           {/* Pre-rendered from the same local meshes used in the viewer. */}
           {/* eslint-disable-next-line @next/next/no-img-element */}
           <img alt="" draggable="false" src={imageUrl(card.image??card.section)}/>
         </span>
         <span className="at-specimen-title"><b>{card.name}</b><small>{card.group}</small><Icon name="arrow" size={17}/></span>
         <span className="at-specimen-note">{card.summary}</span>
       </button>
       <div className="at-specimen-shortcuts">
        <label>
          <Icon name="cube" size={15}/>{groups.length} 个视图<Icon name="down" size={13}/>
          <select aria-label={card.name+"视图"} value="" onChange={e=>{if(e.target.value)open(e.target.value)}}>
            <option value="" disabled>选择{card.name}视图</option>
            {groups.map(g=><option value={g.id} key={g.id}>{g.name}</option>)}
          </select>
        </label>
        {count>0&&<button aria-label={card.name+"课程"} onClick={()=>courses(card.kind)}>
           <Icon name="book" size={15}/>{count} 节课<Icon name="right" size={13}/>
        </button>}
       </div>
      </article>;
    })}</div>:<>
     <div className="at-compare-title"><h3>{comparison.question}</h3>
       <button aria-pressed={tags} onClick={()=>setTags(!tags)}><Icon name="label" size={15}/>{tags?"隐藏标注":"显示标注"}</button>
     </div>
     <div className="at-compare-pair">
      {comparison.examples.map((example,slot)=><CompareStage key={slot} db={db} look={look} example={example} enter={enter} tags={tags}/>)}
     </div>
    </>}
    <p className="at-compare-note"><Icon name="info" size={15}/>{comparison?
      "两个模型可以分别旋转和缩放。各自按窗口取景，不能用图中大小比较实际尺寸。":
      "点击动物打开模型。也可以按视图选择部位，或选择上方主题进行同屏比较。"}</p>
   </div>
 </>;
}

function CompareStage({db,example,enter,tags,look}:Shared&{example:Example;tags:boolean}){
 const container=useRef<HTMLDivElement>(null),overlay=useRef<HTMLDivElement>(null);
 const ref=useRef<AtlasScene|null>(null);
 const [pending,setPending]=useState(true),[failure,setFailure]=useState(""),[initError,setInitError]=useState(false);
 const [attempt,setAttempt]=useState(0);
 // Each side owns a persistent rendering context. Replacing a topic resets
 // the subject and camera, without rebuilding the renderer or its shaders.
 const [selection,setSelection]=useState({example,id:example.key,solo:false,n:0});
 const {id,solo,n}=selection;
 if(selection.example!==example){
   setPending(true);setFailure("");
   setSelection({example,id:example.key,solo:false,n:n+1});
 }
 const selected=db.byId.get(id)!;
 const options=example.picks??db.groups[example.section].map(p=>p.id);
 const reset=()=>setSelection({example,id:example.key,solo:false,n:n+1});
 const update=(key:string)=>setSelection(prev=>({...prev,id:key,n:prev.n+Number(prev.solo)}));
 useEffect(()=>{
   let disposed=false;
   import("./Scene").then(({AtlasScene})=>{
     if(disposed||!container.current||!overlay.current)return;
     const scene=new AtlasScene(container.current,overlay.current,db,{
      select:update,camera:()=>{},fail:setFailure,loading:left=>setPending(left>0)
     },true);
     ref.current=scene;
     // Commit the latest requested view after the asynchronous renderer import.
     setSelection(prev=>({...prev,n:prev.n+1}));
   }).catch(()=>{if(!disposed)setInitError(true)});
   return ()=>{disposed=true;ref.current?.dispose();ref.current=null};
 },[db,attempt]);
 useEffect(()=>{
    const scene=ref.current;
    if(!scene)return;
    scene.apply(compareView(db,example,id,solo,n));
 },[db,example,id,solo,n]);
 useEffect(()=>{ref.current?.setLook(look)},[look,n]);
 useEffect(()=>{ref.current?.labelsVisible(tags)},[tags,n]);
 return <section className="at-compare-panel" aria-label={example.name+"模型"}>
    <div className="at-compare-bar"><b>{example.name}</b>
      <button aria-label={example.name+"复位"} title="复位" onClick={reset}><Icon name="reset" size={16}/></button>
      <button onClick={()=>enter(example,id)}>进入图谱<Icon name="right" size={14}/></button>
    </div>
    <div className="at-stage at-compare-stage">
      <div className="at-canvas" ref={container}/><div className="at-annotations" ref={overlay}/>
      {initError||failure?<div role="alert" className="at-failure"><span>{initError?"三维视图初始化失败，请重试。":failure}</span><button onClick={()=>{setInitError(false);setFailure("");setPending(true);setAttempt(attempt+1)}}>重试</button></div>:
        pending&&<span role="status" className="at-loading"><i/>载入模型</span>}
    </div>
    <div className="at-compare-pick">
      <label className="at-compare-select">
        <span>{labelFor(selected)}</span><Icon name="down" size={14}/>
        <select aria-label={example.name+"结构"} value={id} onChange={e=>update(e.target.value)}>
          {options.map(key=><option key={key} value={key}>{labelFor(db.byId.get(key)!)}</option>)}
        </select>
      </label>
      <button aria-pressed={solo} disabled={pending||!!failure||initError} onClick={()=>setSelection({example,id,solo:!solo,n:n+1})}>
        <Icon name={solo?"undo":"cube"} size={14}/>{solo?"恢复组合":"单独查看"}
      </button>
    </div>
    <p>{example.note}</p>
 </section>;
}
