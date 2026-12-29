import type {Part} from "./catalog";
import {packMesh,unpackMesh,buffers,type MeshPacket} from "./meshPacket";
import {detailSurface} from "./surfaceDetail";

type SurfaceJob={mesh:MeshPacket;part:Part;budget:number};
self.onmessage=({data}:MessageEvent<SurfaceJob>)=>{
 try{
   const base=unpackMesh(data.mesh);
   const referenceFaces=(base.index?.count??base.attributes.position.count)/3;
   const fine=detailSurface(base,data.part,{budget:data.budget,referenceFaces});
   const mesh=fine?packMesh(fine):undefined;
   self.postMessage(mesh,{transfer:mesh?buffers(mesh):[]});
 }catch{self.postMessage(undefined)}
};
