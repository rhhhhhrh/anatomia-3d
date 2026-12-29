import {cutSpecimen,sectionBuffers,type CutRequest} from "./sectionJob";
import {prepareShells,type ShellRequest} from "./specimenShell";
import {buffers} from "./meshPacket";

self.onmessage=({data}:MessageEvent<CutRequest|ShellRequest>)=>{
 try{
   if("prepare" in data){
     const reply=prepareShells(data);
     self.postMessage(reply,{transfer:Object.values(reply.display).flatMap(buffers)});
   }else{
     const reply=cutSpecimen(data);
     self.postMessage(reply,{transfer:reply.result?sectionBuffers(reply.result):[]});
   }
 }catch{self.postMessage({issue:"resource"})}
};
