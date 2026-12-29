import {cutSpecimen,sectionBuffers,type CutRequest} from "./sectionJob";

self.onmessage=({data}:MessageEvent<CutRequest>)=>{
 try{
   const reply=cutSpecimen(data);
   self.postMessage(reply,{transfer:reply.result?sectionBuffers(reply.result):[]});
 }catch{self.postMessage({issue:"resource"})}
};
