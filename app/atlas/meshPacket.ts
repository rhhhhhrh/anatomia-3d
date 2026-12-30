import * as T from "three";

// Only indexed static atlas meshes cross this boundary. A packet must never
// transfer the original GLB's ArrayBuffer, which is shared by the model cache.
type Attribute={name:string;data:T.TypedArray;size:number;normalized:boolean};
export type MeshPacket={attributes:Attribute[];index?:T.TypedArray};
export function packMesh(g:T.BufferGeometry,keys?:readonly string[]):MeshPacket{
 const attributes:Attribute[]=[];
 for(const [name,a] of Object.entries(g.attributes)){
   if(keys&&!keys.includes(name))continue;
   const size=a.itemSize;
   if("data" in a){
     const data=new (a.array.constructor as T.TypedArrayConstructor)(a.count*size);
     for(let i=0;i<a.count;i++){
       const start=i*a.data.stride+a.offset;
       data.set(a.array.subarray(start,start+size),i*size);
     }
     attributes.push({name,data,size,normalized:a.normalized});
   }else attributes.push({name,data:a.array.slice(),size,normalized:a.normalized});
 }
 return {attributes,index:g.index?.array.slice()};
}
export function buffers(packet:MeshPacket){
 const list=packet.attributes.map(a=>a.data.buffer as ArrayBuffer);
 if(packet.index)list.push(packet.index.buffer as ArrayBuffer);
 return list;
}
export function unpackMesh(packet:MeshPacket){
 const g=new T.BufferGeometry();
 for(const a of packet.attributes)g.setAttribute(a.name,new T.BufferAttribute(a.data,a.size,a.normalized));
 if(packet.index)g.setIndex(new T.BufferAttribute(packet.index,1));
 return g;
}
