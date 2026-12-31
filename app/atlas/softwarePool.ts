import {BandEncoder,type Command,type Result} from "./softwareBands";
import type {View} from "./softwareRaster";
import type {Look} from "./softwareLight";

type Pending={id:number;rows:Int32Array;motion:boolean;image:ImageData;complete:()=>void;fail:()=>void;received:Set<number>};

// Rebalance the next view using a sparse sample of the last complete
// frame. The floor keeps work on uncovered rows (projection, depth,
// and large changing silhouettes) in the estimate. No colours are reused.
export function bandRows(image:ImageData,count:number){
  const {data,width,height}=image;
  const rows=new Int32Array(count+1),work=new Float64Array(height);
  rows[count]=height;
  let total=0;
  for(let y=0;y<height;y++){
    let pixels=0;
    const end=(y+1)*width*4;
    for(let k=(y*width+((y*7)&7))*4+3;k<end;k+=32)if(data[k])pixels++;
    total+=pixels+width*.009;
    work[y]=total;
  }
  // A sudden camera or topic jump makes the predictor obsolete for one
  // image. Bound the largest band and leave useful work for every worker.
  const min=Math.max(1,Math.floor(height/(3*count)));
  const max=Math.ceil(2.25*height/count);
  for(let i=1,y=0;i<count;i++){
    const goal=total*i/count;
    while(y<height&&work[y]<goal)y++;
    const low=Math.max(rows[i-1]+min,height-(count-i)*max);
    const high=Math.min(rows[i-1]+max,height-(count-i)*min);
    rows[i]=Math.max(low,Math.min(high,y+1));
  }
  return rows;
}

function workerCount(view:View){
  if(typeof Worker==="undefined"||typeof navigator==="undefined"||view.width*view.height<230400||view.height<96)return 0;
  const cores=Math.max(1,navigator.hardwareConcurrency||2);
  const budget=Math.min(6,Math.ceil(cores*.55),Math.floor(view.height/96));
  // Geometry is resident once per worker, not once per draw call. Avoid
  // multiplying the memory of a large atlas by the number of logical CPUs.
  const buffers=new Set<ArrayBufferLike>();
  for(const s of view.surfaces){
    for(const a of [s.position,s.normal,s.index,s.coords,s.color,s.material.userData.cutSurface?.data]){
      if(a)buffers.add(a.buffer);
    }
  }
  let bytes=0;
  for(const buffer of buffers)bytes+=buffer.byteLength;
  return Math.max(1,Math.min(budget,cores>1?cores-1:1,Math.floor(128*1024*1024/Math.max(1,bytes))));
}

export class SoftwarePool {
  private workers:Worker[]=[];
  private encoder=new BandEncoder();
  private serial=0;
  private pending?:Pending;
  private active?:Int32Array;
  private proposed?:Int32Array;
  private lastWidth=0;
  private timer?:ReturnType<typeof setTimeout>;
  // Local rasterization remains available during a temporary worker failure.
  // Only a fresh motion frame after the cooldown can start a replacement.
  private retryAfter=0;
  get count(){return this.workers.length}

  draw(view:View,look:Look,image:ImageData,resolve:boolean,complete:()=>void,fail:()=>void){
    if(performance.now()<this.retryAfter)return false;
    const count=resolve?this.workers.length:workerCount(view);
    if(!count)return false;
    clearTimeout(this.timer);
    try{
      // Grow on the first image only. Keep a smaller team as a model is
      // refined to avoid a fresh geometry upload on every size change.
      if(this.workers.length>count)this.release();
      if(!this.workers.length){
        for(let i=0;i<count;i++){
          const worker=new Worker(new URL("./softwareWorker.ts",import.meta.url),{type:"module"});
          worker.onmessage=({data}:MessageEvent<Result>)=>this.receive(i,data);
          worker.onmessageerror=worker.onerror=()=>this.reject();
          this.workers.push(worker);
        }
      }
      const id=++this.serial,n=this.workers.length;
      const packet=resolve?undefined:this.encoder.pack(view);
      // Resolve must use the exact rows that own its saved motion depth.
      const previous=resolve?this.active:view.width===this.lastWidth?this.proposed:undefined;
      const rows=previous?.length===n+1&&previous[n]===view.height?previous:
        Int32Array.from({length:n+1},(_,i)=>Math.floor(view.height*i/n));
      if(!resolve){this.active=rows;this.lastWidth=view.width;this.proposed=undefined}
      this.pending={id,image,complete,fail,received:new Set(),rows,motion:!resolve};
      this.timer=setTimeout(()=>this.reject(),9000);
      this.workers.forEach((worker,i)=>{
        const message:Command=packet?{
          id,packet,look,first:rows[i],end:rows[i+1],
        }:{id,resolve:true};
        worker.postMessage(message);
      });
      return true;
    }catch{
      this.retryAfter=performance.now()+30000;
      this.release();
      return false;
    }
  }

  private receive(i:number,{id,data}:Result){
    const pending=this.pending,n=this.workers.length;
    if(!pending||pending.id!==id||pending.received.has(i))return;
    const {image}=pending;
    const first=pending.rows[i],end=pending.rows[i+1];
    if(!(data instanceof Uint8ClampedArray)||data.length!==(end-first)*image.width*4){
      this.reject();return;
    }
    image.data.set(data,first*image.width*4);
    pending.received.add(i);
    if(pending.received.size===n){
      if(pending.motion&&n>1)this.proposed=bandRows(image,n);
      this.cancel();
      pending.complete();
    }
  }

  private reject(){
    const task=this.pending;
    this.retryAfter=performance.now()+30000;
    this.release();
    // Browser policy, missing chunks or a worker exception must not disable
    // the software fallback. Retry the same pose using local time slices.
    task?.fail();
  }

  cancel(){
    this.pending=undefined;
    clearTimeout(this.timer);
    if(this.workers.length)this.timer=setTimeout(()=>this.release(),8000);
  }

  release(){
    this.pending=undefined;
    clearTimeout(this.timer);
    for(const worker of this.workers){
      worker.onmessage=worker.onerror=worker.onmessageerror=null;
      worker.terminate();
    }
    this.active=this.proposed=undefined;
    this.workers=[];
    this.encoder=new BandEncoder();
  }
}
