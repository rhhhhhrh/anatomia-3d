import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {bisect,type Surface} from "../app/atlas/porcine/serialSection";
import type {IndexData} from "../app/atlas/catalog";
import {initialCut,specimenFor} from "../app/atlas/dissection";
import {packMesh,unpackMesh} from "../app/atlas/meshPacket";
import {reflectedSurface} from "../app/atlas/opposingFace";
import {cutSpecimen} from "../app/atlas/sectionJob";
import {sectionPlane} from "../app/atlas/sectionPose";

const material=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide});
function part(geometry:T.BufferGeometry,id="outer",face=false):Surface{
 return {geometry,material,id,label:id,face,primary:!face,order:face?1:0,
   region:point=>point.z>0?"upper":"lower"};
}
function plane(x:number,y:number,z:number,constant=0){
 return new T.Plane(new T.Vector3(x,y,z),constant);
}
function cap(p:T.Plane,side:number,key="cut",width=4){
 const unit=p.clone().normalize(),center=unit.coplanarPoint(new T.Vector3());
 const n=unit.normal.multiplyScalar(-side);
 const g=new T.PlaneGeometry(width,width);
 g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,1),n));
 g.translate(center.x,center.y,center.z);
 return part(g,key,true);
}
function area(s:Surface){
 const {attributes:{position:p},index}=s.geometry;
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
 let sum=0;
 for(let i=0;i<(index?.count??p.count);i+=3){
   a.fromBufferAttribute(p,index?index.getX(i):i);
   b.fromBufferAttribute(p,index?index.getX(i+1):i+1).sub(a);
   c.fromBufferAttribute(p,index?index.getX(i+2):i+2).sub(a);
   const twice=b.cross(c).length();
   assert.ok(twice>0);
   sum+=twice*.5;
 }
 return sum;
}
function inspect(piece:Surface[],limits:T.Plane[]){
 const q=new T.Vector3();
 for(const surface of piece){
   assert.equal(surface.material,material);
   const {position:p}=surface.geometry.attributes;
   assert.ok(area(surface)>0);
   for(let i=0;i<p.count;i++){
     q.fromBufferAttribute(p,i);
     for(const limit of limits)assert.ok(limit.distanceToPoint(q)>-.0002);
   }
 }
}
function mark(g:T.BufferGeometry){
 const p=g.attributes.position;
 const tint:number[]=[],coords:number[]=[];
 for(let i=0;i<p.count;i++){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
   tint.push(.6+.1*x,.5+.12*y,.4+.1*z,.5+.08*x-.02*y);
   coords.push(-10,2*x-3*y+z,x-2*z);
 }
 g.setAttribute("color",new T.Float32BufferAttribute(tint,4));
 g.setAttribute("probe",new T.InterleavedBufferAttribute(new T.InterleavedBuffer(new Float32Array(coords),3),2,1));
}
function checkMark(surface:Surface){
 const {position:p,color:c,probe,normal,uv}=surface.geometry.attributes;
 assert.equal(c.itemSize,4);
 for(let i=0;i<p.count;i++){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
   assert.ok(Math.abs(c.getX(i)-.6-.1*x)<2e-6);
   assert.ok(Math.abs(c.getY(i)-.5-.12*y)<2e-6);
   assert.ok(Math.abs(c.getZ(i)-.4-.1*z)<2e-6);
   assert.ok(Math.abs(c.getW(i)-.5-.08*x+.02*y)<2e-6);
   assert.ok(Math.abs(probe.getX(i)-2*x+3*y-z)<2e-6);
   assert.ok(Math.abs(probe.getY(i)-x+2*z)<2e-6);
   assert.ok(Math.abs(new T.Vector3().fromBufferAttribute(normal,i).length()-1)<1e-6);
   assert.ok(uv.getX(i)>=0&&uv.getX(i)<=1&&uv.getY(i)>=0&&uv.getY(i)<=1);
 }
}

test("successive cuts clip the old caps and new faces in the same local frame, in either order",()=>{
 const source=part(new T.BoxGeometry(4,4,4));
 mark(source.geometry);
 const original=source.geometry.attributes.position.array.slice();
 const planes=[plane(2,0,0,-.7),plane(0,-1,0,-.62),plane(0,0,1,-.3)];
 let released=0;
 source.geometry.addEventListener("dispose",()=>released++);
 material.addEventListener("dispose",()=>released++);
 for(const order of [[0,1,2],[2,1,0],[1,2,0]]){
   let current=[source];
   const limits:T.Plane[]=[];
   const metadata=new Map([["outer",source]]);
   for(const i of order){
     const p=planes[i],a=cap(p,1,"face"+i),b=cap(p,-1,"face"+i);
     mark(a.geometry);mark(b.geometry);
     metadata.set(a.id!,a);
     const before=[...current,a,b];
     const cut=bisect(current,limits,p,[a],[b]);
     assert.ok(cut);
     inspect(cut.positive,[...limits,p]);
     inspect(cut.negative,[...limits,p.clone().negate()]);
     const seen=new Set(before.map(x=>x.geometry));
     for(const s of [...cut.positive,...cut.negative]){
       checkMark(s);
       assert.ok(!seen.has(s.geometry));
       seen.add(s.geometry);
       for(const input of before)assert.notEqual(input.geometry.attributes.position.array.buffer,s.geometry.attributes.position.array.buffer);
     }
     current=cut.positive;
     for(const s of current){
       const target=metadata.get(s.id!)!;
       assert.equal(s.region,target.region);
       assert.equal(s.order,target.order);
       assert.equal(s.face,target.face);
       assert.equal(s.primary,target.primary);
     }
     limits.push(p);
   }
   const x=1.65,y=1.38,z=1.7;
   assert.ok(Math.abs(current.reduce((sum,s)=>sum+area(s),0)-2*(x*y+x*z+y*z))<.00002);
   const outer=current.find(s=>s.primary)!.geometry;
   assert.equal(outer.groups.length,3);
   assert.equal(outer.groups.reduce((sum,g)=>sum+g.count,0),outer.index!.count);
   for(const surface of current)surface.geometry.dispose();
 }
 assert.deepEqual(source.geometry.attributes.position.array,original);
 assert.equal(released,0);
});

test("missing, tangent, repeated and disconnected cuts never create a cap in empty space",()=>{
 const source=part(new T.BoxGeometry(4,4,4)),x=plane(1,0,0);
 const a=cap(x,1),b=cap(x,-1);
 for(const bad of [plane(0,0,0),plane(1,0,0,NaN),plane(1,0,0,2),plane(1,0,0,-5)]){
   assert.equal(bisect([source],[],bad,[a],[b]),undefined);
 }
 assert.equal(bisect([source],[],x,[],[b]),undefined);
 assert.equal(bisect([source],[],x,[a],[]),undefined);
 const side=part(new T.PlaneGeometry(4,4));
 assert.equal(bisect([source],[],x,[side],[b]),undefined);
 const split=bisect([source],[],x,[a],[b])!;
 const y=plane(0,1,0);
 for(const current of [x,x.clone().negate()])assert.equal(bisect(split.positive,[x],current,[a],[b]),undefined);
 const outside=cap(y,1,"hidden",1);outside.geometry.translate(-1,0,0);
 assert.equal(bisect(split.positive,[x],y,[outside],[cap(y,-1)]),undefined);
 const left=new T.BoxGeometry(1,1,1).translate(-2,0,0).toNonIndexed();
 const right=new T.BoxGeometry(1,1,1).translate(2,0,0).toNonIndexed();
 const islands=new T.BufferGeometry();
 islands.setAttribute("position",new T.Float32BufferAttribute([
   ...left.attributes.position.array,...right.attributes.position.array,
 ],3));
 assert.equal(bisect([part(islands)],[],x,[a],[b]),undefined);
});

test("a plane coinciding with mesh edges can split a hollow ring twice without filling its lumen",()=>{
 const ring=part(new T.TorusGeometry(2,.6,16,40).toNonIndexed());
 const z=plane(0,0,1),x=plane(1,0,0);
 const annulus=()=>part(new T.RingGeometry(1.4,2.6,40),"annulus",true);
 const first=bisect([ring],[],z,[annulus()],[annulus()])!;
 assert.ok(first);
 function disks(){
   return [-2,2].map(y=>part(new T.CircleGeometry(.6,16).rotateY(Math.PI/2).translate(0,y,0),"disk",true));
 }
 const second=bisect(first.positive,[z],x,disks(),disks())!;
 assert.ok(second);
 for(const [side,sign] of [[second.positive,1],[second.negative,-1]] as const){
   inspect(side,[z,sign===1?x:x.clone().negate()]);
   const old=side.find(s=>s.id==="annulus")!;
   assert.ok(Math.abs(area(old)*2-area(annulus()))<1e-5);
   assert.equal(side.filter(s=>s.id==="disk").length,2);
   const mesh=new T.Mesh(old.geometry,material);
   const ray=new T.Raycaster(new T.Vector3(sign*.7,0,2),new T.Vector3(0,0,-1));
   assert.equal(ray.intersectObject(mesh).length,0);
   ray.ray.origin.x=sign*1.9;
   assert.ok(ray.intersectObject(mesh).length);
 }
});

test("paired real scaphoid relief retains original samples after a second oblique cut",async()=>{
 const root=new URL("../public/assets/atlas/study/",import.meta.url);
 const {parts}=JSON.parse(readFileSync(new URL("index.json",root),"utf8")) as IndexData;
 const id="scaphoid-r",bone=parts.find(p=>p.id===id)!;
 const src=readFileSync(new URL("models/"+bone.file+".glb",root));
 const buf=src.buffer.slice(src.byteOffset,src.byteOffset+src.byteLength) as ArrayBuffer;
 const model=(await new GLTFLoader().parseAsync(buf,"")).scene.getObjectByName(id) as T.Mesh;
 const g=model.geometry;
 const surfaces={[id]:packMesh(g)};
 const first=sectionPlane(g,initialCut(specimenFor(id)!));
 const next=sectionPlane(g,{axis:"line",normal:[.26,.62,.68],fraction:.50});
 function pair(p:T.Plane,label:string){
   const {result}=cutSpecimen({part:bone,surfaces,normal:p.normal.toArray(),constant:p.constant,resolution:256});
   assert.ok(result?.relief);
   const a=unpackMesh(result.relief);
   return [part(a,label,true),part(reflectedSurface(a,p),label,true)];
 }
 const [a,b]=pair(first,"first"),[c,d]=pair(next,"second");
 const split=bisect([part(g)],[],first,[a],[b])!;
 assert.ok(split);
 for(const [input,restriction] of [[split.positive,first],[split.negative,first.clone().negate()]] as const){
   const split2=bisect(input,[restriction],next,[c],[d])!;
   assert.ok(split2);
   inspect(split2.positive,[restriction,next]);
   inspect(split2.negative,[restriction,next.clone().negate()]);
   for(const chunk of [split2.positive,split2.negative]){
     const old=chunk.find(s=>s.id==="first")!,fresh=chunk.find(s=>s.id==="second")!;
     assert.ok(area(old)>1&&area(fresh)>1);
     assert.equal(old.region,input.find(s=>s.face)!.region);
     assert.equal(fresh.geometry.attributes.color.itemSize,c.geometry.attributes.color.itemSize);
     assert.ok(fresh.geometry.attributes.uv.array.every(v=>v>=0&&v<=1));
   }
 }
});
