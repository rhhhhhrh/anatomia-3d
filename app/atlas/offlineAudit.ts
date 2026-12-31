import {ModelBuffers} from "./bundles";
import {assetRoot} from "./resources";
import type {IndexData} from "./catalog";

type Options={signal:AbortSignal};
type ReadImage=(url:string,options:Options)=>Promise<void>;
type ReadModel=(url:string,pkg:{size:number;hash:string},signal:AbortSignal)=>Promise<unknown>;
export type Audit={models:number;pictures:number;missing:string[]};

function checkImage(url:string,{signal}:Options){
 signal.throwIfAborted();
 return new Promise<void>((resolve,reject)=>{
  const img=new Image();
  const timer=setTimeout(failed,12000);
  function release(){
   clearTimeout(timer);
   signal.removeEventListener("abort",failed);
   img.onload=img.onerror=null;
   img.removeAttribute("src");
  }
  function failed(){
   release();
   reject(signal.reason??Error("Unreadable thumbnail"));
  }
  img.onload=()=>{
   if(!img.naturalWidth||!img.naturalHeight){failed();return}
   release();
   resolve();
  };
  img.onerror=failed;
  signal.addEventListener("abort",failed,{once:true});
  img.src=url;
 });
}

// Local-only, opt-in. Read back each packed GLB through the ordinary
// validation path without evicting the viewport's resources. Release it
// before starting the next model. Bound the number of live images too.
export async function auditFiles(
 packages:IndexData["packages"],pictures:readonly string[],signal:AbortSignal,
 update:(report:Audit)=>void,readImage:ReadImage=checkImage,readModel?:ReadModel
){
 const uncached=new ModelBuffers(0);
 const model=readModel??uncached.read.bind(uncached);
 const missing:string[]=[];
 let scanned=0,seen=0;
 const report=()=>({models:scanned,pictures:seen,missing:missing.slice()});
 signal.throwIfAborted();
 for(const [name,pkg] of Object.entries(packages)){
  signal.throwIfAborted();
  const url=assetRoot+"/models/"+name+".glb?v="+pkg.hash;
  try{await model(url,pkg,signal)}
  catch{signal.throwIfAborted();missing.push("models/"+pkg.hash+".js")}
  signal.throwIfAborted();
  scanned++;update(report());
 }
 const batch=8;
 for(let i=0;i<pictures.length;i+=batch){
  signal.throwIfAborted();
  const files=pictures.slice(i,i+batch);
  const match=await Promise.all(files.map(async file=>{
   try{await readImage(assetRoot+"/images/"+file,{signal});return true}
   catch{signal.throwIfAborted();return false}
  }));
  signal.throwIfAborted();
  match.forEach((ok,j)=>{
   if(!ok)missing.push(assetRoot.replace(/^\.\/ANATOMIA\//,"")+"/images/"+files[j]);
  });
  seen+=files.length;update(report());
 }
 return report();
}
