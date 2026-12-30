import * as T from "three";
import type {Part} from "../catalog";
import type {Surface} from "./serialSection";

// The educational side pose is a stack of independent illustrations. The
// rounded first thoracic segment stops short of the head at the underside.
// Fit this closed collar only on the assembled bench, before shading/picking.
// The saddle, dorsal ridges, nerves and air tubes keep their native vertices.
const collar=27*36+2, triangles=2*(collar-2);
const originalLoft=new WeakMap<T.BufferGeometry,Float32Array>();

// The saddle and the collar share a mesh. Guard the original loft and its
// index order, including on a second call or a future replacement model.
function original(p:Float32Array,index:ArrayLike<number>){
 const xyz=new Uint32Array(p.buffer,p.byteOffset,3*collar);
 let code=2166136261;
 for(const bits of xyz)code=Math.imul(code^bits,16777619);
 for(let i=0;i<3*triangles;i++)code=Math.imul(code^index[i],16777619);
 return (code>>>0)===2385574518;
}

export function locustMount(part:Part,g:T.BufferGeometry):void{
 if(part.id!=="locust-prothorax"||part.species!=="locust"||part.source!=="illustration")return;
 const {position,normal}=g.attributes;
 if(!position||!normal||!("isBufferAttribute" in position)||!("isBufferAttribute" in normal)||
    !(position.array instanceof Float32Array)||!(normal.array instanceof Float32Array)||
    position.itemSize!==3||normal.itemSize!==3||position.count!==6736||normal.count!==position.count||
    g.index?.count!==40368||!original(position.array,g.index.array))return;

 // Move the leading taper towards its own pole. At fixed y,z this is
 // strictly increasing in x (slope >= .06). No extra caps or hidden organs.
 const p=position.clone(),pole=p.getX(0),smooth=T.MathUtils.smoothstep;
 for(let i=1;i<collar;i++){
  const x=p.getX(i),y=p.getY(i);
  const w=.94*(1-smooth(x,-105,-99))*(1-smooth(y,9,23));
  if(w>0)p.setX(i,x-w*(x-pole));
 }
 // Own the two changed attributes. Rebuild normals from the final triangles
 // while keeping every unrelated shell's original shading exactly intact.
 const n=normal.clone();
 originalLoft.set(g,position.array.slice(0,3*collar));
 g.setAttribute("position",p);
 g.setAttribute("normal",n);
 g.computeVertexNormals();
 n.array.set(normal.array.subarray(3*collar),3*collar);
 if(g.boundingBox)g.computeBoundingBox();
 if(g.boundingSphere)g.computeBoundingSphere();
}

// Pins have native coordinates, not a schema version for individual parts.
// Only advance one if it sits on the archived loft and clearly off the
// *entire* current part. A new pin on the saddle can share that same space.
export function locustMountPin(mark:{part?:string;local:number[]},surfaces?:readonly Surface[]){
 const point=new T.Vector3().fromArray(mark.local);
 if(mark.part!=="locust-prothorax")return point;
 const g=surfaces?.find(s=>s.id===mark.part)?.geometry;
 if(!g?.index)return point;
 const old=originalLoft.get(g);
 if(!old)return point;
 const index=g.index.array,p=g.attributes.position;
 const face=new T.Triangle(),nearest=new T.Vector3(),weights=new T.Vector3();
 const tolerance=.0002; // native units; several Float32 ULPs at the joint
 let distance=tolerance*tolerance,source=-1;
 for(let i=0;i<triangles*3;i+=3){
  face.a.fromArray(old,index[i]*3);
  face.b.fromArray(old,index[i+1]*3);
  face.c.fromArray(old,index[i+2]*3);
  const d=face.closestPointToPoint(point,nearest).distanceToSquared(point);
  if(d<distance&&face.getBarycoord(nearest,weights)){
   source=i;
   distance=d;
  }
 }
 if(source<0)return point;
 const guard=(Math.sqrt(distance)+tolerance)**2;
 function current(i:number){
  face.a.fromBufferAttribute(p,index[i]);
  face.b.fromBufferAttribute(p,index[i+1]);
  face.c.fromBufferAttribute(p,index[i+2]);
 }
 current(source);
 const mapped=face.a.clone().multiplyScalar(weights.x)
  .addScaledVector(face.b,weights.y).addScaledVector(face.c,weights.z);
 if(mapped.distanceToSquared(point)<=guard)return point;
 for(let i=0;i<index.length;i+=3){
  current(i);
  if(face.closestPointToPoint(point,nearest).distanceToSquared(point)<=guard)return point;
 }
 return mapped;
}
