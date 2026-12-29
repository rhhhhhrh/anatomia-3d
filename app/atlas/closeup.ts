import type * as T from "three";
import {packMesh,unpackMesh,buffers,type MeshPacket} from "./meshPacket";

type Entry={base:T.BufferGeometry;display?:T.BufferGeometry;tried?:boolean};
const priority=["coronary-l","coronary-r","ascending-aorta","aortic-arch","pulmonary-trunk","marginal-vein","coronary-sinus"];
export const detailedPart=(id:string)=>priority.includes(id)||
 /^(?:scaphoid|lunate|capitate|hamate|trapezoid|trapezium|kidney|talus|femur|humerus)-[lr]$/.test(id);

// One small job in flight. Zooming, changing the lesson and switching back
// to a diagram stay responsive, even on integrated graphics.
export class Closeups{
 private entries=new Map<T.Mesh,Entry>();
 private worker?:Worker;
 private active?:T.Mesh;
 private queue:T.Mesh[]=[];
 private timer?:ReturnType<typeof setTimeout>;
 private stopped=false;
 constructor(private changed:()=>void){}
 update(meshes:T.Mesh[],enabled:boolean,selected:string){
   this.queue=[];
   let showing=0;
   for(const m of meshes){
     const id=m.userData.partId;
     if(!detailedPart(id))continue;
     const wanted=m.visible&&enabled;
     let record=this.entries.get(m);
     if(!record&&wanted){
       record={base:m.geometry};this.entries.set(m,record);
     }
     if(!record)continue;
     m.geometry=wanted&&record.display?record.display:record.base;
     if(wanted&&record.display)showing++;
     if(wanted&&!record.tried)this.queue.push(m);
   }
   const rank=(id:string)=>id===selected?-2:priority.includes(id)?priority.indexOf(id):100;
   this.queue.sort((a,b)=>rank(a.userData.partId)-rank(b.userData.partId));
   this.pump();
   return showing;
 }
 private pump(){
   if(this.active||this.stopped)return;
   clearTimeout(this.timer);
   const next=this.queue.shift();
   if(!next){
     if(this.worker)this.timer=setTimeout(()=>this.stop(),4500);
     return;
   }
   this.active=next;
   const record=this.entries.get(next)!;
   record.tried=true;
   try{
     const worker=this.worker??=new Worker(new URL("./surfaceWorker.ts",import.meta.url),{type:"module"});
     const fail=()=>{
       if(this.worker!==worker)return;
       this.stop();this.stopped=true;
     };
     worker.onerror=fail;worker.onmessageerror=fail;
     worker.onmessage=({data}:MessageEvent<MeshPacket|undefined>)=>{
       if(this.worker!==worker||this.active!==next)return;
       clearTimeout(this.timer);this.active=undefined;
       if(data){
         record.display=unpackMesh(data);
         record.display.computeBoundingBox();record.display.computeBoundingSphere();
         this.changed();
       }else this.pump();
     };
     const packet=packMesh(record.base);
     this.timer=setTimeout(fail,12000);
     worker.postMessage(packet,buffers(packet));
   }catch{this.stop();this.stopped=true}
 }
 private stop(){
   clearTimeout(this.timer);
   this.active=undefined;this.worker?.terminate();this.worker=undefined;
 }
 release(){
   for(const {base,display} of this.entries.values()){
     base.dispose();display?.dispose();
   }
 }
 dispose(){
   this.stopped=true;this.stop();this.queue=[];this.entries.clear();
 }
}
