import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import type {IndexData,Vec3} from "../app/atlas/catalog";
import {buildSectionGeometry,closedSurface} from "../app/atlas/sectionGeometry";
import {sectionPlane} from "../app/atlas/sectionPose";
import {individual} from "../app/atlas/porcine/assemblyCatalog";
import {nativeClusters,nativeLayers} from "../app/atlas/porcine/nativeClusterInventory";
import {nativeFaces,nativeSolids} from "../app/atlas/porcine/nativeSection";
import {bisect,type Surface} from "../app/atlas/porcine/serialSection";
import {splitWindow,subtractWindows} from "../app/atlas/porcine/volumeWindow";

const root="public/assets/atlas/study/";
const index=JSON.parse(readFileSync(root+"index.json","utf8")) as IndexData;
const files=new Map<string,T.Group>();
const mat=new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true});
const V=T.Vector3;
async function source(id:string):Promise<Surface>{
 const p=index.parts.find(p=>p.id===id)!;
 if(!files.has(p.file)){
  const bytes=readFileSync(root+"models/"+p.file+".glb");
  const data=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer;
  files.set(p.file,(await new GLTFLoader().parseAsync(data,"")).scene);
 }
 const mesh=files.get(p.file)!.getObjectByName(id) as T.Mesh;
 assert.equal(mesh.userData.partId,id);
 return {id,label:p.name,primary:true,geometry:mesh.geometry,material:mat};
}

function measure(g:T.BufferGeometry,normal?:T.Vector3){
 const p=g.attributes.position,I=g.index!.array,a=new V(),b=new V(),c=new V();
 let total=0;
 for(let i=0;i<I.length;i+=3){
  a.fromBufferAttribute(p,I[i]);b.fromBufferAttribute(p,I[i+1]);c.fromBufferAttribute(p,I[i+2]);
  if(normal){
   const ar=b.sub(a).cross(c.sub(a)).dot(normal);
   assert.ok(ar>0);total+=ar*.5;
  }else total+=a.dot(b.cross(c))/6;
 }
 return total;
}
function volume(s:Surface[]){return s.reduce((v,item)=>v+measure(item.geometry),0)}

test("the extra whole assets pass multiple axes and oblique sections without bridging gaps",async()=>{
 assert.equal(nativeClusters.size,25);
 assert.equal(individual.size,nativeClusters.size+nativeSolids.size+nativeLayers.size);
 for(const id of ["frog-liver","fish-liver","locust-wall","frog-skin","bird-body",
    "bird-breast","bird-kidneys","fish-rakers","worm-bristles"])assert.ok(!individual.has(id));
 for(const id of nativeClusters.keys()){
  const s=await source(id);
  assert.ok(individual.has(id)&&!nativeSolids.has(id));
  assert.ok(closedSurface(s.geometry));
  let hits=0;
  for(const normal of [[1,0,0],[0,1,0],[0,0,1],[.33,.69,-.29],[1,.22,.41],[.28,-.62,1]] as Vec3[]){
   for(const fraction of [.28,.50,.72]){
    const plane=sectionPlane(s.geometry,{axis:"line",normal,fraction});
    const whole=buildSectionGeometry(s.geometry,plane),pair=nativeFaces(s,plane,mat);
    assert.ok(pair,id);
    if(!whole){assert.deepEqual(pair,{positive:[],negative:[]},id);continue}
    const expected=measure(whole,plane.normal.clone().negate());
    for(const [side,sign] of [[pair.positive,-1],[pair.negative,1]] as const){
     assert.equal(side.length,1);
     const cap=side[0],g=cap.geometry;
     assert.equal(cap.id,id);assert.equal(cap.material,mat);
     assert.equal(g.attributes.color.count,g.attributes.position.count);
     const area=measure(g,plane.normal.clone().multiplyScalar(sign));
     assert.ok(Math.abs(area/expected-1)<.00001,id);
     g.dispose();
    }
    whole.dispose();hits++;
   }
  }
  assert.ok(hits>=3,id);
 }
});

test("a plane in free space is empty, but a moved lobe or user-supplied fragment is rejected",async()=>{
 for(const [id,normal] of [["frog-kidneys",[1,0,0]],["bird-liver",[0,0,1]]] as const){
  const s=await source(id),gap=new T.Plane(new V(...normal),0);
  assert.deepEqual(nativeFaces(s,gap,mat),{positive:[],negative:[]});
  const copy=s.geometry.clone();
  assert.deepEqual(nativeFaces({...s,geometry:copy},gap,mat),{positive:[],negative:[]});
  const p=copy.attributes.position;
  p.setX(0,p.getX(0)+.5);
  assert.equal(nativeFaces({...s,geometry:copy},gap,mat),undefined);
  assert.deepEqual(nativeFaces(s,gap,mat),{positive:[],negative:[]});
  copy.dispose();
 }
});

// A triangulated cap can replace several collinear border edges by one.
// Compare the actual counter-directed segments, including T junctions.
function verifyEdges(items:Surface[]){
 const unpaired=new Map<string,T.Line3>();
 for(const {geometry:g} of items){
  const I=g.index!.array,p=g.attributes.position;
  const pts=Array.from({length:p.count},(_,i)=>new V().fromBufferAttribute(p,i));
  const keys=pts.map(q=>q.toArray().join(","));
  for(let i=0;i<I.length;i+=3)for(let j=0;j<3;j++){
   const a=I[i+j],b=I[i+(j+1)%3];
   if(!unpaired.delete(keys[b]+"|"+keys[a]))unpaired.set(keys[a]+"|"+keys[b],new T.Line3(pts[a],pts[b]));
  }
 }
 const temp=new V(),u=new V(),v=new V();
 for(const line of unpaired.values()){
  if(line.distance()<.0001)continue;
  const p=line.getCenter(new V());
  line.delta(u);
  let found=false;
  for(const other of unpaired.values())if(other.delta(v).dot(u)<0&&
   other.closestPointToPoint(p,true,temp).distanceTo(p)<.0001){found=true;break}
  assert.ok(found,"open edge at "+p.toArray().join(","));
 }
}

test("overlapping windows with a common inclined floor stay closed through a later cut",async()=>{
 const cases:[string,Vec3,number][]=[
  ["bird-liver",[-22.36862262090047,-10.440481464068094,-10.35796594619751],1.5926400582790377],
  ["frog-kidneys",[-7.373162666956583,-13.763972759246826,-8.259099006652832],.4348807411193848],
  ["bird-lungs",[-4.828634579976399,19.132866859436035,10.941878636678059],1.4575858840942384],
  ["fish-gills",[-130.43487548828125,7.350818157196045,8.012017091115315],.3791440275733164]
 ];
 for(const [id,pivot,radius] of cases){
  const s=await source(id),c=new V(...pivot),n=new V(.19,.15,1).normalize();
  const a=new V().crossVectors(n,new V(.317,.537,.692)).normalize(),b=n.clone().cross(a).normalize();
  const floor=new T.Plane(n,-n.dot(c));
  function window(center:T.Vector3,angle:number){
   const r=a.clone().applyAxisAngle(n,angle),t=b.clone().applyAxisAngle(n,angle);
   const cell=[r,t,r.clone().negate(),t.clone().negate()].map(v=>new T.Plane(v,radius-v.dot(center)));
   return [...cell,floor];
  }
  const one=window(c,0),two=window(c.clone().addScaledVector(a,.83*radius),.16);
  const faces=(p:T.Plane)=>nativeFaces(s,p,mat)!;
  const f=splitWindow([s],[],[],one,one.map(faces));assert.ok(f,id);
  const h=splitWindow(f.remainder,[],[one],two,two.map(faces));assert.ok(h,id);
  const axis=a.clone().addScaledVector(b,.47).normalize(),cut=new T.Plane(axis,-axis.dot(c));
  const caps=faces(cut),holes=[one,two];
  const pos=subtractWindows(caps.positive,holes),neg=subtractWindows(caps.negative,holes);
  const last=bisect(h.remainder,[],cut,pos,neg);assert.ok(last,id);
  const split=bisect(f.sample,one,cut,caps.positive,caps.negative);assert.ok(split,id);
  for(const items of [f.sample,f.remainder,h.sample,h.remainder,last.positive,last.negative]){
   assert.ok(volume(items)>0,id);verifyEdges(items);
  }
  const initial=volume([s]);
  const final=volume(split.positive)+volume(split.negative)+volume(h.sample)+volume(last.negative)+volume(last.positive);
  assert.ok(Math.abs(final/initial-1)<.00001,id);
 }
});

// Independent reference for overlaps. At each sample count outward
// crossings from the section plane to +infinity on the ORIGINAL GLB.
// Every point inside one or more shells must be rendered exactly once.
function coverage(g:T.BufferGeometry,plane:T.Plane,source:boolean){
 const n=plane.normal,u=new V(1,0,0);
 if(Math.abs(n.x)>.8)u.set(0,1,0);
 u.cross(n).normalize();const v=new V().crossVectors(n,u);
 const width=363,height=289,counts=new Int16Array(width*height);
 const p=g.attributes.position,tri=g.index!.array,point=new V();
 const pts=Array.from({length:p.count},(_,i)=>{
  point.fromBufferAttribute(p,i);
  return {x:point.dot(u)+width*.5113,y:point.dot(v)+height*.5177,z:plane.distanceToPoint(point)};
 });
 for(let i=0;i<tri.length;i+=3){
  const a=pts[tri[i]],b=pts[tri[i+1]],c=pts[tri[i+2]];
  const dx=b.x-a.x,dy=b.y-a.y,ex=c.x-a.x,ey=c.y-a.y,det=dx*ey-dy*ex;
  if(!det)continue;
  const x0=Math.ceil(Math.min(a.x,b.x,c.x)),x1=Math.max(a.x,b.x,c.x);
  const y0=Math.ceil(Math.min(a.y,b.y,c.y)),y1=Math.max(a.y,b.y,c.y);
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
   const r=((x-a.x)*ey-(y-a.y)*ex)/det,s=(dx*(y-a.y)-dy*(x-a.x))/det;
   if(r<0||s<0||r+s>1)continue;
   if(!source||a.z*(1-r-s)+r*b.z+s*c.z>0)counts[x+width*y]+=source?Math.sign(det):1;
  }
 }
 return counts;
}

test("native carp flank covers the union of actual scales and wall without filling the spaces between them",async()=>{
 const s=await source("fish-wall"),id=s.id!,mat2=new T.MeshStandardMaterial({vertexColors:true});
 assert.ok(individual.has(id)&&nativeLayers.has(id)&&!nativeClusters.has(id)&&!nativeSolids.has(id));
 assert.equal(nativeLayers.get(id)?.[0],409);
 const shifted=s.geometry.clone(),p=shifted.attributes.position;
 p.setZ(p.count-1,p.getZ(p.count-1)+.003);
 const planes=[[1,0,0],[0,1,0],[0,0,1],[.33,.69,-.29],[1,.22,.41],[.28,-.62,1]] as Vec3[];
 let stacked=0;
 for(const normal of planes)for(const fraction of [.28,.50,.72]){
  const plane=sectionPlane(s.geometry,{axis:"line",normal,fraction});
  const pair=nativeFaces(s,plane,mat2)!;
  assert.ok(pair?.positive[0]?.face&&pair.negative[0]?.face,normal.join(",")+" "+fraction);
  const left=pair.positive[0].geometry,right=pair.negative[0].geometry;
  const area=measure(left,plane.normal.clone().negate());
  assert.ok(area>0&&Math.abs(area-measure(right,plane.normal))<1e-8);
  assert.deepEqual(left.attributes.color.array,right.attributes.color.array);
  const q=new V();
  for(let i=0;i<left.attributes.position.count;i++){
   assert.ok(Math.abs(plane.distanceToPoint(q.fromBufferAttribute(left.attributes.position,i)))<.00008);
  }
  if(fraction===.5){
   const expected=coverage(s.geometry,plane,true),actual=coverage(left,plane,false);
   let occupied=0;
   for(let k=0;k<expected.length;k++){
    if(Math.abs(expected[k])>1)stacked++;
    if(expected[k])occupied++;
    if(actual[k]!==Number(expected[k]!==0))
     assert.fail([normal,k,expected[k],actual[k]].join(" "));
   }
   assert.ok(occupied>50);
  }
  left.dispose();right.dispose();
 }
 assert.ok(stacked>50);
 const offset=new T.Plane(new V(0,0,1),-1000);
 assert.deepEqual(nativeFaces(s,offset,mat2),{positive:[],negative:[]});
 assert.equal(nativeFaces({...s,geometry:shifted},offset,mat2),undefined);
 shifted.dispose();mat2.dispose();
});
