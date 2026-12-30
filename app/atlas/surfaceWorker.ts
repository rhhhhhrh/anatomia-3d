import type {Part} from "./catalog";
import {packMesh,unpackMesh,buffers,type MeshPacket} from "./meshPacket";
import {detailSurface} from "./surfaceDetail";
import {liverCapsule} from "./liverCapsule";

type SurfaceJob={mesh:MeshPacket;part:Part;budget:number;vessels?:MeshPacket[]};
self.onmessage=({data}:MessageEvent<SurfaceJob>)=>{
 try{
   const base=unpackMesh(data.mesh);
   const referenceFaces=(base.index?.count??base.attributes.position.count)/3;
   const vessels=data.vessels?.map(unpackMesh);
   const capsule=data.part.id==="liver"?liverCapsule(base,data.budget):undefined;
   const fine=capsule??detailSurface(base,data.part,{budget:data.budget,referenceFaces,vessels});
   const mesh=fine?packMesh(fine):undefined;
   self.postMessage(mesh,{transfer:mesh?buffers(mesh):[]});
 }catch{self.postMessage(undefined)}
};
