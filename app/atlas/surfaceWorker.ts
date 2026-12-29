import {packMesh,unpackMesh,buffers,type MeshPacket} from "./meshPacket";
import {refineSurface} from "./refineSurface";

self.onmessage=({data}:MessageEvent<MeshPacket>)=>{
 try{
   const fine=refineSurface(unpackMesh(data));
   const mesh=fine?packMesh(fine):undefined;
   self.postMessage(mesh,{transfer:mesh?buffers(mesh):[]});
 }catch{self.postMessage(undefined)}
};
