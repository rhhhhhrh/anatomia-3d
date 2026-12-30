import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {profile} from "../app/atlas/appearance";
import type {IndexData} from "../app/atlas/catalog";
import {buildSectionGeometry,closedSurface} from "../app/atlas/sectionGeometry";
import {sectionPlane} from "../app/atlas/sectionPose";
import {assemblies} from "../app/atlas/porcine/assemblyCatalog";
import {nativeFaces,nativeSolids} from "../app/atlas/porcine/nativeSection";
import {bisect,type Surface} from "../app/atlas/porcine/serialSection";
import {splitWindow,subtractWindows} from "../app/atlas/porcine/volumeWindow";

const root=new URL("../public/assets/atlas/study/",import.meta.url);
const {parts}=JSON.parse(readFileSync(new URL("index.json",root),"utf8")) as IndexData;
const files=new Map<string,T.Group>();
const finish=new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true});
const V=T.Vector3;
async function load(id:string):Promise<Surface>{
 const part=parts.find(p=>p.id===id)!;
 if(!files.has(part.file)){
  const bytes=readFileSync(new URL("models/"+part.file+".glb",root));
  const data=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer;
  files.set(part.file,(await new GLTFLoader().parseAsync(data,"")).scene);
 }
 const mesh=files.get(part.file)!.getObjectByName(id) as T.Mesh;
 assert.equal(mesh.userData.partId,id);
 const look=profile(part);
 const material=new T.MeshStandardMaterial({color:look.pigment,side:T.DoubleSide});
 material.userData.tissue=look.tissue;
 return {id,label:part.name,primary:true,geometry:mesh.geometry,material};
}
function check(g:T.BufferGeometry,plane:T.Plane,sign:number){
 const {position:p,normal:n,color:c}=g.attributes,I=g.index!.array;
 assert.ok(p.count===n.count&&p.count===c.count&&c.itemSize===3);
 const a=new V(),b=new V(),d=new V();
 let area=0;
 for(let i=0;i<p.count;i++){
  a.fromBufferAttribute(p,i);
  assert.ok(Math.abs(plane.distanceToPoint(a))<.00012);
  assert.ok(sign*plane.normal.dot(a.fromBufferAttribute(n,i))>.99999);
  assert.ok(c.getX(i)>0&&c.getX(i)<=1&&c.getY(i)>0&&c.getY(i)<=1&&c.getZ(i)>0&&c.getZ(i)<=1);
 }
 for(let i=0;i<I.length;i+=3){
  a.fromBufferAttribute(p,I[i]);
  b.fromBufferAttribute(p,I[i+1]).sub(a);
  d.fromBufferAttribute(p,I[i+2]).sub(a);
  const signed=sign*b.cross(d).dot(plane.normal);
  assert.ok(signed>0);
  area+=signed*.5;
 }
 assert.ok(area>0);
 return area;
}

test("only the 106 reviewed whole parts opt in, and their original meshes produce two facing caps",async()=>{
 const ids=new Set(assemblies.flatMap(s=>s.parts));
 assert.equal(nativeSolids.size,106);
 for(const id of ["frog-wall","worm-wall","bird-radius","worm-gizzard","scaphoid-r","fish-operculum"])
  assert.ok(nativeSolids.has(id));
 for(const id of ["fish-wall","frog-skin","frog-kidneys","locust-wall","bird-body","fish-intestine",
  "frog-duodenum","bird-intestine","rat-humerus-r","finger-l1-distal","finger-r5-distal","finger-r1-proximal"])
  assert.ok(!nativeSolids.has(id));
 for(const id of nativeSolids){
  assert.ok(ids.has(id),id);
  const source=await load(id);
  assert.ok(closedSurface(source.geometry),id);
  const plane=sectionPlane(source.geometry,{axis:"line",normal:[.35,.94,-.31],fraction:.5});
  const pair=nativeFaces(source,plane,finish);
  assert.ok(pair&&pair.positive.length===1&&pair.negative.length===1,id);
  const a=pair.positive[0],b=pair.negative[0];
  for(const s of [a,b]){
   assert.equal(s.material,finish);
   assert.equal(s.id,id);
   assert.equal(s.label,source.label+" · 模拟断面");
   assert.equal(s.face,true);assert.equal(s.primary,false);
  }
  assert.ok(Math.abs(check(a.geometry,plane,-1)-check(b.geometry,plane,1))<1e-7);
  for(const attr of ["position","normal","color"]){
   const first=a.geometry.attributes[attr].array,second=b.geometry.attributes[attr].array;
   assert.notEqual(first.buffer,second.buffer);
   if(attr!=="normal")assert.deepEqual(first,second);
  }
  assert.notEqual(a.geometry.index!.array.buffer,b.geometry.index!.array.buffer);
  a.geometry.dispose();b.geometry.dispose();source.material.dispose();
 }
});

test("missing an ambiguous interior cap rejects the operation, while a plane clear of the part is empty",async()=>{
 const s=await load("frog-mouth");
 const failed=new T.Plane(new V(0,0,1),1.1215925216674805);
 assert.equal(buildSectionGeometry(s.geometry,failed),undefined);
 assert.equal(nativeFaces(s,failed,finish),undefined);
 assert.ok(nativeFaces(s,new T.Plane(new V(0,0,1),failed.constant+.001),finish)?.positive.length);
 for(const offset of [-1000,1000])assert.deepEqual(nativeFaces(s,new T.Plane(new V(0,0,2),offset),finish),
   {positive:[],negative:[]});
 assert.equal(nativeFaces(s,new T.Plane(new V(),0),finish),undefined);
 assert.equal(nativeFaces(s,new T.Plane(new V(0,1,0),NaN),finish),undefined);
 assert.equal(nativeFaces({...s,id:"fish-wall"},failed,finish),undefined);
 assert.equal(nativeFaces({...s,geometry:new T.PlaneGeometry(3,4)},failed,finish),undefined);
 assert.equal(nativeFaces({...s,face:true},failed,finish),undefined);
});

test("rest-space tint is stable, with a distinct rim and no change to the specimen or the input plane",async()=>{
 const s=await load("frog-wall");
 const p=new T.Plane(new V(0,0,2),-32.4),before=p.clone();
 const original=s.geometry.attributes.position.array.slice(),color=s.geometry.attributes.color.array.slice();
 const raw=buildSectionGeometry(s.geometry,p)!;
 const a=nativeFaces(s,p,finish)!,b=nativeFaces(s,p,finish)!;
 const cap=a.positive[0].geometry,c=cap.attributes.color,outline=raw.attributes.position;
 assert.ok(c.count>outline.count&&c.count<=outline.count+768);
 assert.deepEqual(cap.attributes.position.array.slice(0,outline.count*3),outline.array);
 assert.deepEqual(c.array,b.positive[0].geometry.attributes.color.array);
 const mean=(start:number,end:number)=>{
  let sum=0;
  for(let i=start;i<end;i++)sum+=c.getX(i);
  return sum/(end-start);
 };
 assert.ok(mean(outline.count,c.count)>mean(0,outline.count));
 assert.ok(p.equals(before));
 assert.deepEqual(s.geometry.attributes.position.array,original);
 assert.deepEqual(s.geometry.attributes.color.array,color);
 assert.equal(finish.color.getHex(),0xffffff);
 const negative=a.negative[0].geometry;
 cap.attributes.color.setX(0,0);cap.dispose();
 assert.ok(negative.attributes.color.getX(0)>0);
});

function hit(surfaces:Surface[],x:number,y:number){
 const ray=new T.Raycaster(new V(x,y,200),new V(0,0,-1));
 return ray.intersectObjects(surfaces.map(s=>new T.Mesh(s.geometry,s.material)),false);
}
test("native rings stay hollow, and an in-place wall window remains open after a second cut",async()=>{
 const ring=await load("worm-gut-wall");
 const p=sectionPlane(ring.geometry,{axis:"z",normal:[0,0,1],fraction:.5});
 const caps=nativeFaces(ring,p,finish)!;
 assert.ok(caps.positive.length);
 assert.equal(hit(caps.positive,0,0).length,0);
 assert.ok(hit(caps.negative,12,0).length);
 const wall=await load("frog-wall"),x=0,y=-6;
 const hits=hit([wall],x,y);
 assert.ok(hits.length>=2);
 const back=hits[hits.length-1].point.z;
 const cell=[new T.Plane(new V(1,0,0),4),new T.Plane(new V(-1,0,0),4),
  new T.Plane(new V(0,1,0),10),new T.Plane(new V(0,-1,0),-2),new T.Plane(new V(0,0,1),.5-back)];
 const faces=cell.map(t=>nativeFaces(wall,t,finish)!);
 const block=splitWindow([wall],[],[],cell,faces);
 assert.ok(block);
 assert.ok(hit(block.sample,x,y).length);
 assert.equal(hit(block.remainder,x,y).length,0);
 assert.ok(hit(block.remainder,x+7,y).length);
 const plane=new T.Plane(new V(1,.19,0).normalize(),1.1);
 const f=nativeFaces(wall,plane,finish)!;
 const halves=bisect(block.remainder,[],plane,subtractWindows(f.positive,[cell]),subtractWindows(f.negative,[cell]));
 assert.ok(halves);
 assert.equal(hit([...halves.positive,...halves.negative],x,y).length,0);
});
