import {assemblyFor} from "./assemblyCatalog";
import {specimenFor} from "../dissection";

export type BenchMethod="free"|"layers"|"guided";
export type BenchRoute={id:string;method:BenchMethod;held?:true;wide?:true};

export function readBench(p:URLSearchParams):BenchRoute|null{
 const alias=p.get("dissect")==="pig-eye";
 const id=alias?"pig-eye":p.get("bench");
 if(!id||(id!=="pig-eye"&&!specimenFor(id)&&!assemblyFor(id)))return null;
 const method=p.get("method");
 const chosen=method==="guided"?"guided":method==="layers"||alias?"layers":"free";
 return {id,method:chosen,...(chosen==="free"&&p.get("hold")==="1"?{held:true as const}:{}),
  ...(chosen==="free"&&p.get("benchUI")==="focus"?{wide:true as const}:{})};
}

export function writeBench(url:URL,bench:BenchRoute|null){
 const p=url.searchParams;
 p.delete("bench");p.delete("method");p.delete("hold");p.delete("benchUI");
 if(p.get("dissect")==="pig-eye")p.delete("dissect");
 if(bench?.id!=="fish"||bench.method!=="free")p.delete("carpPhoto");
 if(bench){
   p.delete("dissect");p.delete("wrist");
   p.set("bench",bench.id);if(bench.method!=="free")p.set("method",bench.method);
   else{
    if(bench.held)p.set("hold","1");
    if(bench.wide)p.set("benchUI","focus");
   }
 }
 return url;
}
