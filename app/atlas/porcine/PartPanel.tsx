"use client";
import {useState} from "react";
import {labelFor,type Catalog} from "../catalog";
import {specimenFor} from "../dissection";
import {benchName,benchEnglish} from "./bilateralCatalog";
import {assemblyFor,canSection,opening,oppositeAccess,type CarpPose} from "./assemblyCatalog";
import type {FreeBenchStage,Snapshot} from "./FreeBenchStage";
import {Chip,ModalCard,Identity} from "./BenchUI";
import {Icon} from "../Icon";

type Item=Snapshot["pieces"][number];
type Props={item:Item;state:Snapshot;db:Catalog;lab:()=>FreeBenchStage|null;add?:(id:string,folded?:CarpPose)=>void};

export function itemName(db:Catalog,id:string){
 const part=db.byId.get(id);
 return part?labelFor(part):benchName(db,id);
}
function PartSelector({db,keys,start,close,submit}:{db:Catalog;keys:string[];start:string;
 close:()=>void;submit:(s:string[])=>void}){
 const [chosen,change]=useState([start]);
 const [query,filter]=useState("");
 const list=keys.filter(k=>[itemName(db,k),benchEnglish(db,k)].some(v=>v?.toLowerCase().includes(query.trim().toLowerCase())));
 return <ModalCard title="选择要一起分离的部位" close={close}>
  <div className="pe-pick-row">
   <input type="search" value={query} className="pe-query" onChange={e=>filter(e.currentTarget.value)} placeholder="查找结构" aria-label="查找结构"/>
   <button className="pe-link" onClick={()=>change([])}>清空选择</button>
  </div>
  <div className="pe-cards pe-partlist">
   {list.map(k=><button key={k} aria-pressed={chosen.includes(k)}
     onClick={()=>change(chosen.includes(k)?chosen.filter(x=>x!==k):[...chosen,k])}>
     <Identity id={k}/><span><b>{itemName(db,k)}</b></span>
     {chosen.includes(k)&&<Icon name="check" size={16}/>}</button>)}
  </div>
  {!list.length&&<p>没有匹配的结构。</p>}
  <div className="pe-decision">
   <small>{chosen.length===keys.length?"原件至少要保留一个部位":"选中部位保持相对位置"}</small>
   <button disabled={!chosen.length||chosen.length===keys.length} className="pe-accent"
    onClick={()=>submit(chosen)}>分离 {chosen.length} 个部位</button>
  </div>
 </ModalCard>;
}
export function PartPanel({item,state,db,lab,add}:Props){
 const [many,more]=useState(false);
 const group=assemblyFor(item.id,item.carp);
 if(!group)return null;
 const keys=group.parts.filter(id=>item.parts.includes(id));
 const active=state.part&&keys.includes(state.part)?state.part:keys[0];
 const part=db.byId.get(active);
 const spec=specimenFor(active);
 const multiple=keys.length>1,preset=opening(group,keys),far=oppositeAccess(group,keys);
 const access=item.arched?[far,preset]:[preset,far];
 return <section className="pe-group pe-parts">
  <div className="pe-group-title"><b>{group.title} · {keys.length} 个部位</b>
    {keys.length>2&&<button className="pe-link" onClick={()=>more(true)}>多选分离</button>}
  </div>
  {multiple&&<>
   {access.map(action=>action&&<button type="button" className="pe-chip pe-wide pe-access" key={action.title}
    onClick={()=>lab()?.detach(action.ids,true)}>
    <Icon name="atlas" size={15}/>{action.title}<Icon name="right" size={15}/></button>)}
   <div className="pe-part-select">
    <Identity id={active}/>
    <select value={active} aria-label="选择组合部位" onChange={e=>lab()?.choosePart(e.currentTarget.value,true)}>
     {keys.map(id=><option key={id} value={id}>{itemName(db,id)}{canSection(id,item.carp)?" · 可切":""}</option>)}
    </select>
   </div>
   <div className="pe-duo pe-part-actions">
    <Chip active={!!state.solo} icon="eye" onClick={()=>lab()?.choosePart(active,!state.solo)}>{state.solo?"显示组合":"单看部位"}</Chip>
    <button className="pe-accent" onClick={()=>lab()?.detach([active])}>分离部位</button>
   </div>
  </>}
  {state.canJoin&&<button className="pe-chip pe-wide" onClick={()=>lab()?.join()}><Icon name="reset" size={14}/>重新组合同源部位</button>}
  {add&&multiple&&(item.carp===3||item.carp===4)&&<div className="pe-other-carp">
   <button className="pe-link pe-other-fin" type="button" onClick={()=>add("fish",!item.folded)}
   title="保留当前标本和切口，在台面另放一尾完整鲤鱼"><Icon name="plus" size={14}/>另取一尾{item.folded?"展鳍":"收鳍"}鲤鱼</button>
   {item.carp===4&&<button className="pe-link pe-other-form" type="button" onClick={()=>add("fish",item.arched?true:"arched")}
   title={item.arched?"另放一尾收鳍标本":"另放一尾按反侧实拍拟合的弯尾标本，原有切口会保留"}><Icon name="plus" size={14}/>另取一尾{item.arched?"收鳍":"弯尾"}鲤鱼</button>}
  </div>}
  {multiple?<p>{state.solo?"暂时隐藏了其他部位，显示组合可恢复。":"在模型上点选部位，或用列表查看被遮挡的结构。"}{canSection(active,item.carp)?"本部位支持原位切分。":"列表中「可切」标出能原位处理的部位。"} </p>:
    <p>{benchEnglish(db,active)}{item.cuttable?" · 可切分":" · 可翻转、观察和标记，暂不支持切面"}</p>}
  {add&&spec&&!canSection(active,item.carp)&&<button className="pe-link pe-local-copy" onClick={()=>add(active)}>另取切分标本 · {spec.title??part?.name}<Icon name="right" size={14}/></button>}
  {many&&<PartSelector keys={keys} start={active} db={db} close={()=>more(false)} submit={ids=>{more(false);lab()?.detach(ids)}}/>}
 </section>
}
