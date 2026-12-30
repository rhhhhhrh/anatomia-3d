"use client";
import {useState} from "react";
import type {Catalog} from "../catalog";
import {Icon} from "../Icon";
import {ModalCard,Identity,displayName} from "./BenchUI";
import {readFiles,writeFile,binCount,type BenchFile,type Bin} from "./benchFiles";

type Props={
 db:Catalog;initial:string;close:()=>void;
 save:(title:string)=>BenchFile;open:(file:BenchFile)=>void;
};
function list(){
 try{return readFiles(localStorage)}catch{return []}
}
function when(n:number){
 return new Intl.DateTimeFormat("zh-CN",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",hour12:false}).format(n);
}
type Pending={bin:Bin;file:BenchFile|null};

export function BenchLibrary({db,initial,close,save,open}:Props){
 const [bins,setBins]=useState(list);
 const [title,setTitle]=useState(initial.slice(0,40));
 const [notice,report]=useState("");
 const [pending,confirm]=useState<Pending>();
 const entries=bins.filter(b=>b.raw!==null).sort((a,b)=>(b.file?.date??0)-(a.file?.date??0));
 const name=title.trim();
 const match=entries.find(b=>b.file?.title===name);
 function commit({bin,file}:Pending){
  confirm(undefined);
  try{
   writeFile(localStorage,bin,file);
   report(file?"已保存「"+file.title+"」":"已删除存档");
  }catch(e){
   report(e instanceof Error&&e.message==="changed"?"这个位置刚在其他页面被修改，请核对列表再操作。":"保存空间不足或本地存储不可用，操作未完成。");
  }
  setBins(list());
 }
 function capture(){
  if(!name)return;
  const bin=match??bins.find(b=>b.raw===null);
  if(!bin){report("已存满。可用相同名称更新旧存档，或先删除一份。");return}
  try{
   const next={bin,file:save(name)};
   if(match)confirm(next);else commit(next);
  }catch{report("这次实验太大或仍在计算，未保存。")}
 }
 return <ModalCard close={close} title="实验存档">
  <section className="pe-library">
   <p>保存自主实验的样品、切面、位置和标记。只保存在这个浏览器，清除网站数据后会丢失。读取后可撤销，旧的撤销记录不写入存档。</p>
   {!bins.length?<p role="alert">当前浏览器未开放本地存储，仍可继续实验。</p>:<>
    <form onSubmit={e=>{e.preventDefault();capture()}}>
     <input aria-label="存档名称" disabled={!!pending} maxLength={40} placeholder="给这次实验取个名字" value={title}
       onChange={e=>{setTitle(e.currentTarget.value);report("")}}/>
     <button className="pe-accent" disabled={!!pending||!name}>{match?"更新存档":"保存当前"}</button>
    </form>
    {pending?<div className="pe-confirm" role="group" aria-label="确认更改">
      <b>{pending.file?"覆盖":"删除"}「{pending.bin.file?.title??"无效存档"}」？此操作无法撤销。</b>
      <button className="pe-flat" onClick={()=>confirm(undefined)}>取消</button>
      <button className="pe-flat pe-warn" onClick={()=>commit(pending)}>{pending.file?"确认覆盖":"确认删除"}</button>
     </div>:<div className="pe-library-status"><span role="status">{notice||"本机存档"}</span><span>{entries.length} / {binCount}</span></div>}
    {!entries.length&&<div className="pe-no-files">保存后可以在这里继续实验</div>}
    {entries.map(bin=>{
     const file=bin.file;
     return <div key={bin.index} className="pe-doc">
      {file?<><Identity id={file.sources[0].id}/>
       <div><b>{file.title}</b>
        <small>{file.sources.map(s=>displayName(db,s.id)).join("、")}</small>
        <small>{when(file.date)} · {file.items.length} 件样品 · {file.marks.length} 处标记</small>
       </div>
       <button className="pe-open" disabled={!!pending} onClick={()=>open(file)} aria-label={"读取 "+file.title}>读取</button>
      </>:<div><b>无法读取此存档</b><small>文件损坏或版本不兼容</small></div>}
      <button title="删除存档" disabled={!!pending} aria-label={"删除 "+(file?.title??"无效存档")} className="pe-flat pe-warn"
        onClick={()=>confirm({bin,file:null})}><Icon name="close" size={17}/></button>
     </div>;
    })}
   </>}
  </section>
 </ModalCard>;
}
