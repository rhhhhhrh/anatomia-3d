"use client";
import {useEffect,useRef,useState} from "react";
import type {Catalog} from "./catalog";
import {auditFiles,type Audit} from "./offlineAudit";
import {sitePath} from "./resources";
import {Icon} from "./Icon";

export function DiskPanel({db,pictures}:{db:Catalog;pictures:readonly string[]}){
 const task=useRef<AbortController|null>(null);
 const [state,report]=useState<Audit>({models:0,pictures:0,missing:[]});
 const [phase,setPhase]=useState<"idle"|"checking"|"complete"|"stopped"|"failed">("idle");
 const models=Object.keys(db.packages).length;
 const scanning=phase==="checking",done=phase==="complete";
 const total=models+pictures.length;
 useEffect(()=>()=>task.current?.abort(),[]);
 async function check(){
  if(task.current){
   task.current.abort();task.current=null;setPhase("stopped");return;
  }
  const work=task.current=new AbortController();
  const active=()=>work===task.current&&!work.signal.aborted;
  report({models:0,pictures:0,missing:[]});setPhase("checking");
  try{
   const last=await auditFiles(db.packages,pictures,work.signal,p=>{if(active())report(p)});
   if(active()){report(last);setPhase("complete")}
  }catch{if(active())setPhase("failed")}
  finally{if(work===task.current)task.current=null}
 }
 const label=scanning?state.models<models?"正在检查模型":"正在检查缩略图":
  done?(state.missing.length?state.missing.length+" 个文件无法读取":"模型和缩略图均可读取"):
  phase==="failed"?"检查中断，请重试":phase==="stopped"?"已停止检查":"从本机读取";
 return <div className="at-help at-scroll at-disk-help">
  <p>图谱、动物对照、课程和虚拟解剖都能断网使用。跨天不失效。移动时请将网页与旁边的 ANATOMIA 文件夹一起复制。</p>
  <section className="at-disk-check" data-warning={done&&state.missing.length>0}>
   <div><div><b role="status">{label}</b>
    <small>{scanning?state.models+" / ":""}{models} 个模型包 · {scanning?state.pictures+" / ":""}{pictures.length} 张缩略图</small></div>
    <button type="button" onClick={check}>{scanning?"停止检查":phase==="idle"?"检查本地文件":"重新检查"}</button>
   </div>
   {scanning&&<progress aria-label="本地文件检查进度" value={state.models+state.pictures} max={total}/>}
   {done&&state.missing.length>0&&<details open>
    <summary>从原离线包重新复制这些文件，再刷新检查</summary>
    <ul>{state.missing.map(file=><li key={file}>ANATOMIA/{file}</li>)}</ul>
   </details>}
  </section>
  <h3><Icon name="notes" size={17}/>保留实验和学习记录</h3>
  <p>在自主实验中按 <kbd>Ctrl + S</kbd>，可开启本标签页暂存。刷新后点「恢复暂存」。关闭标签页前，选择「导出当前实验」保存文件。</p>
  <p>更换电脑或入口后，在「存档」中点「从文件打开」。学习记录单独保存，请在「我的学习」导出或导入收藏、课程进度与个人笔记。</p>
  <h3><Icon name="link" size={17}/>本地说明和其他入口</h3>
  <p><a href={sitePath("/offline-guide")} target="_blank" rel="noreferrer">离线使用说明、模型来源与组件许可</a></p>
  <p>使用 <a href={sitePath("/camera-color-pen")} target="_blank" rel="noreferrer">红笔预览</a> 或 <a href={sitePath("/lab")} target="_blank" rel="noreferrer">原实验台</a> 前，请先启动本机主站。外部参考资料需联网。</p>
 </div>
}
