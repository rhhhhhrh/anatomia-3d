"use client";
import {useRef,useState} from "react";
import {exportBench,unpackBench} from "./portableBench";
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
 const [preview,selectFile]=useState<BenchFile>();
 const [reading,setReading]=useState(false);
 const input=useRef<HTMLInputElement>(null);
 const blocked=!!pending||!!preview||reading;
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
 function backup(){
  try{
   exportBench(save(name||initial));
   report("已请求导出 JSON 文件，可在离线版或本机主站打开。");
  }catch{report("当前实验仍在计算或过大，未能导出。")}
 }
 async function chooseFile(file:File){
  setReading(true);report("正在检查文件…");
  try{selectFile(await unpackBench(file));report("")}
  catch{report("无法读取。请选择从实验台导出的完整 JSON 文件。")}
  finally{setReading(false)}
 }
 function capture(){
  if(!name||blocked)return;
  const bin=match??bins.find(b=>b.raw===null);
  if(!bin){report("已存满。可用相同名称更新旧存档，或先删除一份。");return}
  try{
   const next={bin,file:save(name)};
   if(match)confirm(next);else commit(next);
  }catch{report("这次实验太大或仍在计算，未保存。")}
 }
 return <ModalCard close={close} title="实验存档">
  <section className="pe-library">
   <p>保留样品、切面、位置和标记。读取后可以撤销，文件不包含撤销历史。</p>
   <div className="pe-transfer">
    <div><b>文件备份</b><small>主站和离线版可互相读取</small></div>
    <button type="button" className="pe-flat" disabled={blocked} onClick={backup}>导出当前实验</button>
    <input hidden ref={input} type="file" accept=".json,application/json" aria-label="选择实验文件" onChange={e=>{
     const file=e.currentTarget.files?.[0];e.currentTarget.value="";
     if(file&&!blocked)void chooseFile(file);
    }}/>
    <button type="button" className="pe-flat" disabled={blocked} onClick={()=>input.current?.click()}>从文件打开</button>
   </div>
   {preview&&<div className="pe-file-preview" role="group" aria-label="确认打开实验文件">
    <div><b>{preview.title}</b><small>{when(preview.date)} · {preview.items.length} 件样品 · {preview.marks.length} 处标记</small>
     <small>打开后不覆盖浏览器存档</small>
    </div>
    <button className="pe-flat" onClick={()=>selectFile(undefined)}>取消</button>
    <button className="pe-accent" onClick={()=>open(preview)}>打开实验</button>
   </div>}
   {notice&&<div className="pe-transfer-notice" role="status">{notice}</div>}
   {!bins.length?<p role="alert">浏览器存储不可用，可以导出文件保留实验。</p>:<>
    <form onSubmit={e=>{e.preventDefault();capture()}}>
     <input aria-label="存档名称" disabled={blocked} maxLength={40} placeholder="给这次实验取个名字" value={title}
       onChange={e=>{setTitle(e.currentTarget.value);report("")}}/>
     <button className="pe-accent" disabled={blocked||!name}>{match?"更新存档":"保存当前"}</button>
    </form>
    {pending?<div className="pe-confirm" role="group" aria-label="确认更改">
      <b>{pending.file?"覆盖":"删除"}「{pending.bin.file?.title??"无效存档"}」？此操作无法撤销。</b>
      <button className="pe-flat" onClick={()=>confirm(undefined)}>取消</button>
      <button className="pe-flat pe-warn" onClick={()=>commit(pending)}>{pending.file?"确认覆盖":"确认删除"}</button>
     </div>:<div className="pe-library-status"><span>浏览器存档 · 清除网站数据后会丢失</span><span>{entries.length} / {binCount}</span></div>}
    {!entries.length&&<div className="pe-no-files">保存后可以在这里继续实验</div>}
    {entries.map(bin=>{
     const file=bin.file;
     return <div key={bin.index} className="pe-doc">
      {file?<><Identity id={file.sources[0].id}/>
       <div><b>{file.title}</b>
        <small>{file.sources.map(s=>displayName(db,s.id)).join("、")}</small>
        <small>{when(file.date)} · {file.items.length} 件样品 · {file.marks.length} 处标记</small>
       </div>
       <button className="pe-open" disabled={blocked} onClick={()=>open(file)} aria-label={"读取 "+file.title}>读取</button>
      </>:<div><b>无法读取此存档</b><small>文件损坏或版本不兼容</small></div>}
      <button title="删除存档" disabled={blocked} aria-label={"删除 "+(file?.title??"无效存档")} className="pe-flat pe-warn"
        onClick={()=>confirm({bin,file:null})}><Icon name="close" size={17}/></button>
     </div>;
    })}
   </>}
  </section>
 </ModalCard>;
}
