import type {Catalog} from "./catalog";
import {lessons} from "./learning";
import type {Notes} from "./Panels";
import {progressKey,readProgress,type Progress} from "./studyRoute";

export const studyKey="anatomia.atlas.study.v1";
const format="anatomia.study/1";
// Enough for the current atlas at 3,000 fully escaped characters per note.
const limit=12*1024*1024;
type Store=Pick<Storage,"getItem"|"setItem">;
export type Study={data:Notes;progress:Progress|null};
export type Snapshot=Study&{raw:string|null;cursor:string|null};
export type ApplyStudy=(base:Snapshot,next:Study)=>void;

function record(value:unknown):value is Record<string,unknown>{
 return !!value&&typeof value==="object"&&!Array.isArray(value);
}
function check(db:Catalog,value:unknown):Study{
 if(!record(value))throw Error("invalid");
 const {saved,completed,entries,progress}=value;
 if(!Array.isArray(saved)||saved.length>db.byId.size||new Set(saved).size!==saved.length||
    !saved.every(id=>typeof id==="string"&&db.byId.has(id))||
    !Array.isArray(completed)||completed.length>lessons.length||new Set(completed).size!==completed.length||
    !completed.every(id=>lessons.some(l=>l.id===id))||!record(entries))throw Error("invalid");
 const notes=Object.entries(entries);
 if(notes.length>db.byId.size||notes.some(([id,text])=>!db.byId.has(id)||typeof text!=="string"||!text.length||text.length>3000))throw Error("invalid");
 let step:Progress|null=null;
 if(progress!==null){
  if(!record(progress)||Object.keys(progress).length!==2)throw Error("invalid");
  const lesson=lessons.find(l=>l.id===progress.id);
  const index=progress.step;
  if(!lesson||typeof index!=="number"||!Number.isInteger(index)||index<0||index>=lesson.ids.length)throw Error("invalid");
  step={id:lesson.id,step:index};
 }
 return {data:{saved,completed,entries:entries as Notes["entries"]},progress:step};
}

export function packStudy(db:Catalog,{data,progress}:Study){
 const checked=check(db,{saved:data.saved,completed:data.completed,entries:data.entries,
  progress:progress&&{id:progress.id,step:progress.step}});
 return JSON.stringify({format,...checked.data,progress:checked.progress});
}
export async function unpackStudy(db:Catalog,file:Pick<File,"size"|"arrayBuffer">){
 if(!Number.isSafeInteger(file.size)||file.size<1||file.size>limit)throw Error("size");
 const bytes=await file.arrayBuffer();
 if(bytes.byteLength!==file.size)throw Error("size");
 const value:unknown=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
 if(!record(value)||value.format!==format||Object.keys(value).length!==5)throw Error("invalid");
 return check(db,value);
}
export function exportStudy(db:Catalog,study:Study){
 const blob=new Blob([packStudy(db,study)],{type:"application/json"});
 if(blob.size>limit)throw Error("size");
 const url=URL.createObjectURL(blob);
 try{
  const link=document.createElement("a");
  link.download="ANATOMIA-学习记录-"+new Date().toISOString().slice(0,19).replace(/[:T]/g,"-")+".json";
  link.href=url;
  link.click();
 }finally{setTimeout(()=>URL.revokeObjectURL(url),15000)}
}

// An imported position lives beside the notes until a regular lesson
// writes the existing resume key. This keeps the whole import atomic.
export function lastProgress(storage:Store){
 const cursor=readProgress(storage.getItem(progressKey));
 if(cursor)return cursor;
 const resume=JSON.parse(storage.getItem(studyKey)??"{}")?.resume;
 return resume?readProgress(JSON.stringify(resume)):null;
}
export function snapshotStudy(db:Catalog,storage:Store):Snapshot{
 const raw=storage.getItem(studyKey),cursor=storage.getItem(progressKey);
 const current:unknown=raw===null?{saved:[],completed:[],entries:{}}:JSON.parse(raw);
 if(!record(current)||Object.keys(current).some(k=>!["saved","completed","entries","resume"].includes(k)))throw Error("invalid");
 const progress=cursor===null?current.resume??null:JSON.parse(cursor);
 if(cursor!==null&&!progress)throw Error("invalid");
 return {...check(db,{saved:[],completed:[],entries:{},...current,progress}),raw,cursor};
}
export function mergeStudy(base:Study,file:Study,replace:ReadonlySet<string>){
 const {data}=base,entries={...data.entries};
 const conflicts:string[]=[];
 for(const [id,text] of Object.entries(file.data.entries)){
  if(entries[id]===text)continue;
  if(Object.hasOwn(entries,id)){
   conflicts.push(id);
   if(!replace.has(id))continue;
  }
  entries[id]=text;
 }
 const saved=[...new Set([...data.saved,...file.data.saved])];
 const completed=[...new Set([...data.completed,...file.data.completed])];
 const next={data:{saved,completed,entries},progress:base.progress??file.progress};
 return {next,conflicts,added:{saved:saved.length-data.saved.length,completed:completed.length-data.completed.length,
  entries:Object.keys(entries).length-Object.keys(data.entries).length}};
}
export function writeStudyNotes(storage:Store,{data,progress}:Study,cursor=storage.getItem(progressKey)){
 storage.setItem(studyKey,JSON.stringify({...data,resume:!cursor&&progress?progress:undefined}));
}
export function commitStudy(storage:Store,base:Snapshot,next:Study){
 if(storage.getItem(studyKey)!==base.raw||storage.getItem(progressKey)!==base.cursor)throw Error("changed");
 if(JSON.stringify(base.data)===JSON.stringify(next.data)&&base.progress===next.progress)return;
 writeStudyNotes(storage,next,base.cursor);
}
