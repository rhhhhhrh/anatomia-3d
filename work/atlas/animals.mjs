import fs from "node:fs";
import * as T from "three";
import {describe,bake} from "./mesh.mjs";
export const attribution={
  rat:"Rat Skeleton by rednasnai, NIH 3D 3DPX-000361 v2, CC BY. Reoriented, lit and recolored.",
  frog:"Frog Dissection Kit by Meghan McCarthy, NIH 3D 3DPX-000268 v2, CC BY. Reoriented, lit and recolored.",
};
function source(species,item){
 const b=fs.readFileSync("public/assets/models/anatomy/candidates/"+species+"/"+species+"_"+item+"_candidate.glb");
 const json=JSON.parse(b.toString("utf8",20,20+b.readUInt32LE(12)));
 const start=28+b.readUInt32LE(12);
 const arr=idx=>{
  const a=json.accessors[idx],view=json.bufferViews[a.bufferView],offset=start+(view.byteOffset||0)+(a.byteOffset||0);
  if(![5125,5126].includes(a.componentType)||view.byteStride)throw Error("Unhandled NIH asset layout");
  const Typed=a.componentType===5126?Float32Array:Uint32Array;
  return new Typed(b.buffer,b.byteOffset+offset,(a.type==="VEC3"?3:1)*a.count).slice();
 };
 const primitive=json.meshes[0].primitives[0],p=arr(primitive.attributes.POSITION),t=arr(primitive.indices);
 const g=new T.BufferGeometry();
 g.setAttribute("position",new T.BufferAttribute(p,3));g.setIndex(new T.BufferAttribute(t,1));g.computeVertexNormals();
 if(species==="rat")g.rotateX(-Math.PI/2);
 g.center();
 return {p,n:g.getAttribute("normal").array,t};
}
export function animals(){
 const parts=[];
 for(const [species,system,name,en,color] of [
  ["frog","body","蛙体外壳","Frog body shell","#9eb777"],
  ["frog","organs","蛙内脏组合","Frog organ assembly","#d78765"],
  ["rat","skeleton","大鼠骨骼","Rat skeleton","#eedcc4"],
 ]){
   const id=species+"-"+system;
   const g={id,name,en,species,system,file:id,tags:[species],source:"nih",...source(species,system)};
   g.color=color;
   describe(g);bake([g],12);parts.push(g);
 }
 return parts;
}
