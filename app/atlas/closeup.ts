import type * as T from "three";
import type {Part} from "./catalog";
import {buffers,packMesh,unpackMesh,type MeshPacket} from "./meshPacket";

type Entry={source:T.BufferGeometry;display?:T.BufferGeometry;attempted:number;last:number};
type Contact={vessels?:readonly T.BufferGeometry[]};
type Job=Contact & {entry:Entry;part:Part;budget:number};
export type SurfaceRequest=Contact & {mesh:T.Mesh;part:Part;source:T.BufferGeometry};
type View={selected:string;center?:string;software:boolean;overview:boolean;show:boolean};
type Sample={ids:string[];ready:number;projection:T.Matrix4;viewer:T.Matrix4;model:T.Matrix4};
const vascular=new Set(["coronary-l","coronary-r","coronary-sinus","marginal-vein","aortic-arch","ascending-aorta","pulmonary-trunk"]);
const faces=(g:T.BufferGeometry)=>(g.index?.count??g.attributes.position.count)/3;
const size=(p:Part)=>{
 const [x,y,z]=p.size;
 return Math.max(x*y,x*z,y*z);
};

// The chosen specimen and the structure under a settled magnified view
// take priority. The surface field itself never depends on the camera.
export function surfacePlan(candidates:SurfaceRequest[],view:View){
 const {selected,software,overview}=view;
 const maxJobs=software?3:overview?7:18;
 let available=software?96000:overview?136000:414000;
 const choices:{request:SurfaceRequest;budget:number}[]=[];
 const rank=(p:Part)=>p.id===view.center?5:p.id===selected?4:p.id==="heart"?3:vascular.has(p.id)?2:1;
 for(const request of candidates.filter(c=>c.mesh.visible&&c.part.system!=="eye")
   .sort((a,b)=>rank(b.part)-rank(a.part)||size(b.part)-size(a.part))){
   const {part,source}=request,base=faces(source);
   // A fitted exterior can replace a much larger set of original
   // components in the software viewer, within its lower face budget.
   if(software&&!overview&&part.id==="liver"&&base>100000&&available>=68000){
     const budget=Math.min(86000,available);
     choices.push({request,budget});available-=budget;
     if(choices.length>=maxJobs||available<512)break;
     continue;
   }
   if(!base||base>available)continue;
   const focused=selected===part.id||view.center===part.id;
   const target=software?(focused?36000:9500):
     overview?(focused?40000:16500):
     part.id==="heart"?128000:
     focused?Math.min(156000,Math.max(56000,base*3)):
     vascular.has(part.id)?Math.max(12000,base*2):
     Math.min(42000,Math.max(candidates.length<=6?20000:7500,base*2));
   const budget=Math.min(available,Math.max(Math.floor(target),base));
   choices.push({request,budget});
   available-=budget;
   if(choices.length>=maxJobs||available<512)break;
 }
 return choices;
}

// One transferable job at a time. Source GLBs and procedural atlas charts
// stay in the scene. A worker response never writes directly to a mesh.
export class Closeups{
 private entries=new Map<T.Mesh,Entry>();
 private published=new Map<T.Mesh,T.BufferGeometry>();
 private worker?:Worker;
 private active?:Job;
 private queue:Job[]=[];
 private timer?:ReturnType<typeof setTimeout>;
 private stopped=false;
 private retryAfter=0;
 private tick=0;
 private focus?:string;
 private sample?:Sample;
 private settle?:ReturnType<typeof setTimeout>;
 constructor(private changed:()=>void){}
 // Refine the object the user actually zoomed toward, even when it is a
 // small bone in a full-body view. Repainting a worker response must not
 // trigger another full-scene raycast or disturb an in-progress orbit.
 inspect(orbit:T.OrthographicCamera,model:T.Group,ids:string[],ready:number,pick:()=>string|undefined){
   const last=this.sample;
   if(this.stopped)return;
   if(orbit.zoom<1.32||!ready||ids.length<2){
     if(!last)return;
     this.sample=undefined;
     clearTimeout(this.settle);this.focus=undefined;
     return;
   }
   if(last&&last.ids===ids&&last.ready===ready&&last.viewer.equals(orbit.matrixWorld)&&
      last.projection.equals(orbit.projectionMatrix)&&last.model.equals(model.matrixWorld))return;
   const sample=this.sample={ids,ready,viewer:orbit.matrixWorld.clone(),
     projection:orbit.projectionMatrix.clone(),model:model.matrixWorld.clone()};
   clearTimeout(this.settle);
   this.settle=setTimeout(()=>{
     if(this.stopped||this.sample!==sample)return;
     const hit=pick();
     if(!hit||hit===this.focus)return;
     this.focus=hit;this.changed();
   },240);
 }
 // Before any material or chamber pass, put the exact source back. This
 // avoids baking relief a second time when another GLB arrives later.
 restore(){
   for(const [mesh,base] of this.published)mesh.geometry=base;
   this.published.clear();
 }
 update(candidates:SurfaceRequest[],view:View){
   this.tick++;
   this.queue=[];
   let triangles=0;
   const ready=!this.stopped&&performance.now()>=this.retryAfter;
   const limit=view.software?102000:view.overview?160000:470000;
   for(const {request:{mesh,part,source,vessels},budget} of surfacePlan(candidates,{...view,center:this.focus})){
     let entry=this.entries.get(mesh);
     if(!entry||entry.source!==source){
       entry?.display?.dispose();
       entry={source,attempted:0,last:this.tick};
       this.entries.set(mesh,entry);
     }
     entry.last=this.tick;
     const cost=entry.display?faces(entry.display):0;
     const crowded=triangles+cost>limit;
     if(view.show&&entry.display&&!crowded){
       this.published.set(mesh,mesh.geometry);
       mesh.geometry=entry.display;
       triangles+=cost;
     }
     // Keep a high-resolution cached mesh while inspecting its neighbours.
     // Evict or reduce only under actual pressure or on renderer fallback.
     const reduce=(crowded||view.software)&&cost>1.15*budget;
     if(ready&&entry!==this.active?.entry&&budget!==entry.attempted&&
           (entry.attempted*1.5<budget||reduce))this.queue.push({entry,part,budget,vessels});
   }
   this.trim();
   this.pump();
   return {count:this.published.size,triangles,pending:this.queue.length+Number(!!this.active)};
 }
 private trim(){
   let total=0;
   for(const e of this.entries.values())if(e.display)total+=faces(e.display);
   if(total<=685000)return;
   const stale=[...this.entries].filter(([,e])=>e.last!==this.tick&&e!==this.active?.entry)
     .sort((a,b)=>a[1].last-b[1].last);
   for(const [mesh,e] of stale){
     if(e.display){total-=faces(e.display);e.display.dispose()}
     this.entries.delete(mesh);
     if(total<=685000)return;
   }
 }
 private pump(){
   if(this.active||this.stopped)return;
   clearTimeout(this.timer);
   const job=this.queue.shift();
   if(!job){
     if(this.worker)this.timer=setTimeout(()=>this.stop(),4500);
     return;
   }
   this.active=job;
   const {entry,part,budget}=job;
   entry.attempted=budget;
   try{
     const worker=this.worker??=new Worker(new URL("./surfaceWorker.ts",import.meta.url),{type:"module"});
     const fail=()=>{
       if(this.worker!==worker)return;
       this.defer(entry);this.changed();
     };
     worker.onerror=fail;worker.onmessageerror=fail;
     worker.onmessage=({data}:MessageEvent<MeshPacket|undefined>)=>{
       if(this.worker!==worker||this.active!==job)return;
       clearTimeout(this.timer);this.active=undefined;
       if(data&&entry.last===this.tick){
         const display=unpackMesh(data);
         display.computeBoundingBox();display.computeBoundingSphere();
         entry.display?.dispose();entry.display=display;
       }else if(entry.last!==this.tick){
         entry.attempted=entry.display?faces(entry.display):0;
       }
       this.changed();
     };
     // Recompute the groove on the refined wall. Interpolating a thin
     // vessel footprint from the coarse atlas leaves angular shoulders.
     // Only positions and indices are needed for the area integral.
     const mesh=packMesh(entry.source);
     const vessels=job.vessels?.map(g=>packMesh(g,["position"]));
     this.timer=setTimeout(fail,12000);
     worker.postMessage({mesh,part,budget,vessels},[...buffers(mesh),...(vessels?.flatMap(buffers)??[])]);
   }catch{this.defer(entry)}
 }
 // A suspended tab can time out once. Keep the current display and let a
 // later view request try again, without polling or retrying every frame.
 private defer(entry:Entry){
   this.stop();this.queue=[];
   entry.attempted=entry.display?faces(entry.display):0;
   this.retryAfter=performance.now()+30000;
 }
 private stop(){
   clearTimeout(this.timer);this.active=undefined;
   this.worker?.terminate();this.worker=undefined;
 }
 release(){
   clearTimeout(this.settle);this.sample=undefined;this.focus=undefined;
   this.restore();
   for(const {display} of this.entries.values())display?.dispose();
 }
 dispose(){
   this.stopped=true;this.stop();clearTimeout(this.settle);this.queue=[];this.entries.clear();this.published.clear();
 }
}
