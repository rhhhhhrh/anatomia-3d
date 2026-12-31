import {describe,validFile,type BenchFile} from "./benchFiles";
import {packBench} from "./portableBench";
import type {Frame} from "./Tray";

// One atomic value is both the opt-in and the last complete recipe.
// Only the archive dialog creates or removes it. The five manual bins
// are in a different storage area and have their own keys.
const key="anatomia.bench.tab.v1";
export const tabTitle="本标签页暂存";
type Access=()=>Pick<Storage,"getItem"|"setItem"|"removeItem">;
const access:Access=()=>window.sessionStorage;
export type TabCopy={raw:string|null;file?:BenchFile};

export function readTab(get:Access=access):TabCopy|undefined{
 let raw:string|null;
 try{raw=get().getItem(key)}catch{return}
 if(raw&&raw.length<512000)try{
  const file:unknown=JSON.parse(raw)?.bench;
  if(validFile(file)&&packBench(file)===raw)return {raw,file};
 }catch{/* Leave unreadable data untouched until the user clears it. */}
 return {raw};
}

export function writeTab(previous:TabCopy,file:BenchFile|null,get:Access=access){
 const storage=get();
 if(storage.getItem(key)!==previous.raw)throw Error("changed");
 if(!file){storage.removeItem(key);return}
 if(previous.raw!==null&&!previous.file)throw Error("damaged");
 // Reopening the same copy should not advance its timestamp.
 if(previous.file&&packBench({...file,date:previous.file.date})===previous.raw)return previous;
 const raw=packBench(file);
 storage.setItem(key,raw);
 return {raw,file};
}

// Permission to update this exact copy belongs to a live stage. A reload,
// a new stage or a duplicated tab can see the old copy but cannot write it.
export type TabSession=ReturnType<typeof followTab>;
export function followTab(get:Access=access){
 let items:Frame["items"]|undefined,marks:Frame["marks"]|undefined;
 let current:TabCopy|undefined;
 function owns(copy:TabCopy){
  return !!current&&current.raw===copy.raw;
 }
 function save(previous:TabCopy,file:BenchFile|null){
  current=writeTab(previous,file,get);
 }
 // Stage.recover resolves even on cancellation. Only a successful rebuild
 // publishes a new item array through the stage's update event.
 async function recover(copy:TabCopy,open:()=>Promise<void>){
  const before=items,prior=current;
  current=undefined;
  await open();
  if(items===before){current=prior;return}
  if(!copy.file||readTab(get)?.raw!==copy.raw)return "changed";
  current=copy;
 }
 function observe(frame:Frame){
  // Ignore selection, camera motion and in-progress gestures.
  if(!frame.items.length||items===frame.items&&marks===frame.marks)return;
  const initial=!items;
  items=frame.items;marks=frame.marks;
  if(initial)return readTab(get)?.file?"available":undefined;
  if(!current)return;
  try{save(current,describe(frame,tabTitle))}
  catch(e){
   current=undefined;
   return e instanceof Error&&e.message==="changed"?"changed":"failed";
  }
 }
 return {observe,owns,save,recover};
}
