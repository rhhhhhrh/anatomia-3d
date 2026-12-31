import {readAsset} from "./resources";

type Package={size:number;hash:string};
type FetchBuffer=(url:string,init:{signal:AbortSignal})=>Promise<Response>;

/** Only immutable, hash-addressed GLBs are shared between the atlas and
 * comparison viewports. Never share a mesh or its mutable material. */
export class ModelBuffers {
 private data=new Map<string,{payload:ArrayBuffer;hash:string}>();
 private bytes=0;
 constructor(private limit=24*1024*1024,private timeoutMs=25000){}
 get size(){return this.bytes}
 drop(url:string){
   const prior=this.data.get(url);
   if(prior){this.bytes-=prior.payload.byteLength;this.data.delete(url)}
 }
 async read(url:string,pkg:Package,signal:AbortSignal,request:FetchBuffer=readAsset){
   signal.throwIfAborted();
   const cached=this.data.get(url);
   if(cached&&cached.payload.byteLength===pkg.size&&cached.hash===pkg.hash){
     this.data.delete(url);this.data.set(url,cached);
     return cached.payload;
   }
   const cancel=new AbortController();
   const abort=()=>cancel.abort(signal.reason);
   const expire=()=>cancel.abort(new DOMException("Model request timed out","TimeoutError"));
   let timer=setTimeout(expire,this.timeoutMs);
   signal.addEventListener("abort",abort,{once:true});
   try {
     const result=await request(url,{signal:cancel.signal});
     if(!result.ok)throw Error("Model unavailable");
     if(!result.body||!Number.isSafeInteger(pkg.size)||pkg.size<20||pkg.size>64*1024*1024)
       throw Error("Unexpected model size");
     // Timeout only a stalled transfer. A slow machine may still be receiving
     // data and must never cache or parse a truncated model.
     const payload=new ArrayBuffer(pkg.size),out=new Uint8Array(payload);
     const reader=result.body.getReader();
     let written=0;
     const stop=()=>{void reader.cancel().catch(()=>{})};
     cancel.signal.addEventListener("abort",stop,{once:true});
     try{
       while(true){
         cancel.signal.throwIfAborted();
         const {done,value}=await reader.read();
         if(done)break;
         if(written+value.length>out.length){stop();throw Error("Unexpected model size")}
         if(!value.length)continue;
         out.set(value,written);written+=value.length;
         clearTimeout(timer);timer=setTimeout(expire,this.timeoutMs);
       }
     }finally{
       clearTimeout(timer);cancel.signal.removeEventListener("abort",stop);reader.releaseLock();
     }
     cancel.signal.throwIfAborted();
     if(written!==pkg.size)throw Error("Unexpected model size");
     const header=new DataView(payload);
     if(header.getUint32(0,true)!==0x46546c67||header.getUint32(4,true)!==2||header.getUint32(8,true)!==pkg.size)
       throw Error("Invalid GLB");
     if(globalThis.crypto?.subtle){
       const digest=await crypto.subtle.digest("SHA-256",payload);
       const hash=Array.from(new Uint8Array(digest,0,8),b=>b.toString(16).padStart(2,"0")).join("");
       cancel.signal.throwIfAborted();
       if(hash!==pkg.hash)throw Error("Unexpected model content");
     }
     if(payload.byteLength<=this.limit){
       this.drop(url);
       while(this.bytes+payload.byteLength>this.limit)this.drop(this.data.keys().next().value!);
       this.data.set(url,{payload,hash:pkg.hash});this.bytes+=payload.byteLength;
     }
     return payload;
   }finally{
     clearTimeout(timer);signal.removeEventListener("abort",abort);
   }
 }
}
export const modelBuffers=new ModelBuffers();

// One parser budget per viewport, shared across camera and topic changes.
// Finishing an outdated file releases its slot without reporting progress for
// the wrong subject. A file still wanted in the next view is fetched once.
export class ModelQueue{
 private wanted=new Set<string>();
 private busy=new Set<string>();
 private total=0;
 constructor(
   private load:(file:string)=>Promise<void>,
   private progress:(left:number,total:number)=>void,
   private failure:(file:string)=>void
 ){}
 needs(file:string){return this.wanted.has(file)}
 replace(files:string[]){
   this.wanted=new Set(files);
   this.total=this.wanted.size;
   this.progress(this.total,this.total);
   this.drain();
 }
 clear(){this.wanted.clear()}
 private drain(){
   for(const file of this.wanted){
     if(this.busy.size>=3)break;
     if(this.busy.has(file))continue;
     this.busy.add(file);
     void this.start(file);
   }
 }
 private async start(file:string){
   try{await this.load(file)}
   catch{if(this.needs(file))this.failure(file)}
   finally{
     this.busy.delete(file);
     if(this.wanted.delete(file))this.progress(this.wanted.size,this.total);
     this.drain();
   }
 }
}
