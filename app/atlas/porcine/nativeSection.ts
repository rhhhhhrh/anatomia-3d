import {carpSectionDepth} from "./carpSectionFilm";
import {fittedBackCover} from "./carpBilateral";
import {panelCap} from "./panelFinish";
import {visceralCap} from "./visceralFinish";
import * as T from "three";
import {buildSectionGeometry,closedSurface} from "../sectionGeometry";
import {otherSide} from "../sectionPose";
import {mottle} from "./eyeFinish";
import type {Surface} from "./serialSection";

import {nativeSolids} from "./nativeInventory";
import {nativeClusters,nativeLayers} from "./nativeClusterInventory";
import {fittedGut} from "./carpGut";
import {fittedTrunk,restoreTrunkRim} from "./carpTrunk";
import {clusterCap} from "./nativeClusters";
export {nativeSolids};

const next=(i:number)=>i%3===2?i-2:i+1;
type Shell=NonNullable<ReturnType<typeof closedSurface>>;

// Earcut starts with samples on the outline only. Bisect shared diagonals,
// never outline edges, so tint can vary across the interior without moving
// the rim, joining separate islands or filling a hole. Both incident faces
// must keep their winding at the actual Float32 upload precision.
function interior(points:T.Vector3[],indices:number[],n:T.Vector3,pitch:number){
 const rim:T.Line3[]=[];
 const limit=points.length+768;
 const u=new T.Vector3(),v=new T.Vector3();
 function area(a:T.Vector3,b:T.Vector3,c:T.Vector3){
  return u.subVectors(b,a).cross(v.subVectors(c,a)).dot(n);
 }
 function safe(i:number,m:T.Vector3){
  const a=points[indices[i]],b=points[indices[next(i)]],c=points[indices[next(next(i))]];
  const min=area(a,b,c)*.2;
  return area(a,m,c)>min&&area(m,b,c)>min;
 }
 function split(i:number,m:number){
  const j=next(i);
  indices.push(m,indices[j],indices[next(j)]);
  indices[j]=m;
 }
 for(let pass=0;pass<7&&points.length<limit;pass++){
  const count=points.length,edges=new Map<number,number>();
  const pairs:{i:number;j:number;lengthSq:number}[]=[];
  for(let i=0;i<indices.length;i++){
   const a=indices[i],b=indices[next(i)],key=Math.min(a,b)*count+Math.max(a,b);
   const j=edges.get(key);
   if(j===undefined){edges.set(key,i);continue}
   edges.delete(key);
   const lengthSq=points[a].distanceToSquared(points[b]);
   if(lengthSq>pitch*pitch)pairs.push({i,j,lengthSq});
  }
  if(!pass)for(const i of edges.values())rim.push(new T.Line3(points[indices[i]],points[indices[next(i)]]));
  const used=new Uint8Array(indices.length/3);
  pairs.sort((a,b)=>b.lengthSq-a.lengthSq);
  for(const {i,j} of pairs){
   const f=Math.floor(i/3),g=Math.floor(j/3);
   if(used[f]||used[g])continue;
   const m=points[indices[i]].clone().lerp(points[indices[next(i)]],.5);
   m.set(Math.fround(m.x),Math.fround(m.y),Math.fround(m.z));
   if(!safe(i,m)||!safe(j,m))continue;
   used[f]=used[g]=1;
   const id=points.push(m)-1;
   split(i,id);split(j,id);
   if(points.length===limit)break;
  }
  if(points.length===count)break;
 }
 return rim;
}

// A longitudinal cut may have thousands of outline segments. Search a
// narrow slab along its longest axis, including edges of any inner rings.
function rimLookup(points:T.Vector3[],rim:T.Line3[],width:number){
 const box=new T.Box3().setFromPoints(points),size=box.getSize(new T.Vector3());
 const axis=size.x>size.y&&size.x>size.z?"x":size.y>size.z?"y":"z";
 const bins=Array.from({length:48},()=>[] as T.Line3[]);
 const scale=bins.length/size[axis];
 const bin=(v:number)=>T.MathUtils.clamp(Math.floor((v-box.min[axis])*scale),0,bins.length-1);
 for(const edge of rim){
  const a=edge.start[axis],b=edge.end[axis],last=bin(Math.max(a,b)+width);
  for(let k=bin(Math.min(a,b)-width);k<=last;k++)bins[k].push(edge);
 }
 const closest=new T.Vector3();
 return (q:T.Vector3)=>{
  let d2=width*width;
  for(const e of bins[bin(q[axis])]){
   d2=Math.min(d2,e.closestPointToPoint(q,true,closest).distanceToSquared(q));
  }
  return 1-T.MathUtils.smoothstep(Math.sqrt(d2),0,width);
 };
}

function finish(cap:T.BufferGeometry,source:Surface,shell:Shell){
 const p=cap.attributes.position,n=new T.Vector3().fromBufferAttribute(cap.attributes.normal,0);
 const points=Array.from({length:p.count},(_,i)=>new T.Vector3().fromBufferAttribute(p,i));
 const indices=Array.from(cap.index!.array);
 const {center,half}=shell,span=2*Math.max(half.x,half.y,half.z);
 const rim=interior(points,indices,n,span*.043);
 const mat=source.material as T.MeshStandardMaterial;
 const tissue=mat.userData.tissue,bone=tissue==="bone",skin=tissue==="skin";
 const pigment=mat.color?.clone()??new T.Color(0xb17058);
 const tint=new T.Color(bone?0xc38964:skin?0xcb8569:0xab5340);
 const base=pigment.lerp(tint,bone?.49:skin?.61:.25);
 const edgeScale=Math.max(.001,Math.min(span*.042,Math.min(half.x,half.y,half.z)*.17));
 const rimWeight=rimLookup(points,rim,edgeScale);
 const pos=new Float32Array(points.length*3),norm=new Float32Array(pos.length),rgb=new Float32Array(pos.length);
 const at=new T.Vector3();
 for(let i=0;i<points.length;i++){
  const q=points[i];
  q.toArray(pos,i*3);n.toArray(norm,i*3);
  const edge=i<p.count?1:rimWeight(q);
  // The same field is evaluated in rest coordinates for all planes.
  const {x,y,z}=at.subVectors(q,center).multiplyScalar(8/span);
  const warm=mottle(x,y,z),grain=mottle(2.9*y+5,2.9*z,2.9*x);
  const value=1+.094*warm+.052*grain+(bone?.14:-.14)*edge;
  rgb[3*i]=Math.min(1,base.r*(value+.026*warm));
  rgb[3*i+1]=Math.min(1,base.g*value);
  rgb[3*i+2]=Math.min(1,base.b*(value-.035*warm));
 }
 cap.setAttribute("position",new T.BufferAttribute(pos,3));
 cap.setAttribute("normal",new T.BufferAttribute(norm,3));
 cap.setAttribute("color",new T.BufferAttribute(rgb,3));
 cap.setIndex(indices);
}

/** Always pass the intact assembly surface, including for subsequent cuts.
 * Empty pairs mean the plane never crossed this solid. An undefined result
 * means the entire operation must be rejected rather than leave a gap. */
export function nativeFaces(source:Surface,plane:T.Plane,material:T.Material,bounds?:readonly T.Plane[]):
 {positive:Surface[];negative:Surface[]}|undefined{
 if(!source.id||source.face)return;
 const layered=source.id==="fish-body"||nativeLayers.has(source.id),multiple=layered||nativeClusters.has(source.id)||
  (source.id==="fish-muscle"&&fittedTrunk(source.geometry));
 const gut=source.id==="fish-intestine"&&fittedGut(source.geometry);
 const back=source.id==="fish-operculum-far"&&fittedBackCover(source.geometry);
 if(!multiple&&!nativeSolids.has(source.id)&&!gut&&!back)return;
 const length=plane.normal.length();
 if(!(length>0)||!Number.isFinite(length)||!Number.isFinite(plane.constant/length))return;
 const shell=closedSurface(source.geometry);
 if(!shell)return;
 const cap=multiple?clusterCap(source.id,source.geometry,plane,bounds):buildSectionGeometry(source.geometry,plane);
 if(cap===null)return {positive:[],negative:[]};
 if(multiple&&!cap)return;
 if(!cap){
  const {x,y,z}=plane.normal,{xyz,triangles}=shell;
  let above=false,below=false;
  for(const index of triangles){
   const i=3*index,d=x*xyz[i]+y*xyz[i+1]+z*xyz[i+2]+plane.constant;
   if(!Number.isFinite(d))return;
   above||=d>0;below||=d<0;
   if(above&&below)return;
  }
  return {positive:[],negative:[]};
 }
 if(gut&&!restoreTrunkRim(cap)){cap.dispose();return}
 if(source.id==="fish-wall"||source.id==="fish-body")carpSectionDepth(source.geometry,cap,material);
 if(!layered)finish(cap,source,shell);
 if(source.id==="frog-wall")panelCap(source.geometry,cap);
 else visceralCap(source,cap);
 const face=(geometry:T.BufferGeometry):Surface=>({
  geometry,material,id:source.id,label:source.label+" · 模拟断面",face:true,primary:false
 });
 return {positive:[face(cap)],negative:[face(otherSide(cap))]};
}
