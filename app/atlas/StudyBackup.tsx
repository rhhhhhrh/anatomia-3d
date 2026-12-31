import {useRef,useState} from "react";
import {labelFor,type Catalog} from "./catalog";
import {lessons} from "./learning";
import {groups} from "./studyRoute";
import {exportStudy,mergeStudy,snapshotStudy,unpackStudy,type ApplyStudy,type Snapshot,type Study} from "./studyFile";

type Props=Study&{db:Catalog;apply:ApplyStudy};
type Preview={file:Study;base:Snapshot};
function position(progress:Study["progress"]){
 return progress&&"「"+lessons.find(l=>l.id===progress.id)?.name+"」第 "+(progress.step+1)+" 个观察点";
}
export function StudyBackup({db,data,progress,apply}:Props){
 const input=useRef<HTMLInputElement>(null);
 const [reading,busy]=useState(false);
 const [notice,report]=useState("");
 const [preview,show]=useState<Preview>();
 const [replace,choose]=useState(new Set<string>());
 const plan=preview&&mergeStudy(preview.base,preview.file,replace);
 function backup(){
  try{
   exportStudy(db,{data,progress});
   report("已请求下载 JSON 备份，文件中包含个人笔记，请妥善保管。");
  }catch{report("无法导出学习记录，请检查浏览器是否允许下载。")}
 }
 function inspect(file:Study,changed=false){
  choose(new Set());
  try{
   show({file,base:snapshotStudy(db,localStorage)});
   report(changed?"本机记录已变化，已重新生成预览。请重新核对替换选项。":"");
  }catch{
   show(undefined);report("无法安全读取本机记录，未合并。仍可导出当前学习记录。");
  }
 }
 async function load(file:File){
  busy(true);report("正在检查学习记录…");
  try{inspect(await unpackStudy(db,file))}
  catch{report("文件无效或版本不兼容。请选择从「我的学习」导出的完整 JSON 文件。")}
  finally{busy(false)}
 }
 function confirm(){
  if(!preview||!plan)return;
  try{
   apply(preview.base,plan.next);
   show(undefined);choose(new Set());
   report("已合并学习记录。新增 "+plan.added.completed+" 课、"+plan.added.saved+" 项收藏、"+plan.added.entries+" 篇笔记，替换 "+replace.size+" 篇笔记。");
  }catch(e){
   if(e instanceof Error&&e.message==="changed"){inspect(preview.file,true);return}
   report(e instanceof Error&&e.message==="unsaved"?"当前页面有未保存的更改，未合并。请先导出当前记录，再刷新核对。":
    "未合并，原记录已保留。请检查浏览器存储权限和可用空间。");
  }
 }
 return <div className="lc-backup">
  <div className="lc-list-head">
   <h2>我的学习</h2>
   <div className="lc-backup-actions">
    <button type="button" onClick={backup} disabled={reading}>导出学习记录</button>
    <input ref={input} hidden type="file" accept=".json,application/json" aria-label="选择学习记录文件" onChange={e=>{
     const file=e.currentTarget.files?.[0];e.currentTarget.value="";
     if(file&&!reading&&!preview)void load(file);
    }}/>
    <button type="button" disabled={reading||!!preview} onClick={()=>input.current?.click()}>导入学习记录</button>
   </div>
  </div>
  <p>记录保存在此浏览器。换电脑或移动离线文件夹前，请先备份。文件含个人笔记，请妥善保管。</p>
  {notice&&!preview&&<p role="status">{notice}</p>}
  {preview&&plan&&<section className="lc-merge" aria-label="合并学习记录预览">
   <h3>合并学习记录</h3>
   <p>文件中有 {preview.file.data.completed.length} 门已完成课程、{preview.file.data.saved.length} 项收藏、{Object.keys(preview.file.data.entries).length} 篇笔记。</p>
   <p>将新增 {plan.added.completed} 门课程、{plan.added.saved} 项收藏、{plan.added.entries} 篇笔记。已有的课程和收藏会保留。</p>
   {preview.file.progress&&<p>{preview.base.progress?"保留本机续学位置":"恢复文件中的续学位置"}{position(plan.next.progress)}。</p>}
   {!!plan.conflicts.length&&<>
    <p><b>{plan.conflicts.length} 篇笔记内容不同，默认保留当前笔记。</b>勾选后才会替换对应内容。</p>
    <div className="lc-differences">
     {plan.conflicts.map(id=>{
      const part=db.byId.get(id)!;
      const name=groups.find(g=>g.id===part.species)?.name+" · "+labelFor(part);
      return <div key={id} role="group" aria-label={name+"笔记"}>
       <b>{name}</b>
       <div className="lc-pair">
        <div><small>当前笔记</small><p>{preview.base.data.entries[id]}</p></div>
        <div><small>文件笔记</small><p>{preview.file.data.entries[id]}</p></div>
       </div>
       <label><input type="checkbox" checked={replace.has(id)} onChange={e=>{
        const next=new Set(replace);
        if(e.target.checked)next.add(id);else next.delete(id);
        choose(next);
       }}/>用文件笔记替换当前笔记</label>
      </div>;
     })}
    </div>
   </>}
   {notice&&<p role="status">{notice}</p>}
   <div className="lc-backup-actions">
    {replace.size>0&&<strong>将替换 {replace.size} 篇笔记</strong>}
    <button type="button" onClick={()=>{show(undefined);choose(new Set());report("")}}>取消</button>
    <button type="button" onClick={confirm}>确认合并</button>
   </div>
  </section>}
 </div>;
}
