import {cutSpecimen,prepareFaces,sectionBuffers,type CutRequest,type FaceBatch} from "./sectionJob";
import {prepareShells,type ShellRequest} from "./specimenShell";
import {buffers} from "./meshPacket";

self.onmessage=({data}:MessageEvent<CutRequest|ShellRequest|FaceBatch>)=>{
 try{
   if("batch" in data){
     const execute=prepareFaces(data.source);
     for(const query of data.batch){
       const reply=execute(query);
       self.postMessage({...reply,index:query.index},{transfer:reply.result?sectionBuffers(reply.result):[]});
     }
   }else if("prepare" in data){
     const reply=prepareShells(data);
     self.postMessage(reply,{transfer:Object.values(reply.display).flatMap(buffers)});
   }else{
     const reply=cutSpecimen(data);
     self.postMessage(reply,{transfer:reply.result?sectionBuffers(reply.result):[]});
   }
 }catch{self.postMessage({issue:"resource"})}
};
