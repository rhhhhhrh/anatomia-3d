import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
import type {IndexData,Part} from "../app/atlas/catalog";
import {Closeups,surfacePlan} from "../app/atlas/closeup";
import {alignedCut,components,heartCavities,heartVessels,specimenFor} from "../app/atlas/dissection";
import {splitCavitySection} from "../app/atlas/cavitySection";
import {sculptEpicardium} from "../app/atlas/epicardium";
import {prepareShells} from "../app/atlas/specimenShell";
import {localSpecimen} from "../app/atlas/localSpecimen";
import {packMesh,unpackMesh,type MeshPacket} from "../app/atlas/meshPacket";
import {splitSectionGeometry,splitShellGeometry} from "../app/atlas/sectionGeometry";
import {sectionPlane} from "../app/atlas/sectionPose";
import {detailSurface} from "../app/atlas/surfaceDetail";
import {softenVesselJoin} from "../app/atlas/vesselJoin";
import {prepareWildSurface,wildProfile} from "../app/atlas/wildSurface";

const root=new URL("../public/assets/atlas/study/",import.meta.url);
const data=JSON.parse(readFileSync(new URL("index.json",root),"utf8")) as IndexData;
const byId=(id:string)=>data.parts.find(p=>p.id===id)!;
const faces=(g:T.BufferGeometry)=>g.index!.count/3;
async function load(part:Part){
 const b=readFileSync(new URL("models/"+part.file+".glb",root));
 const gltf=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength) as ArrayBuffer,"");
 return (gltf.scene.getObjectByName(part.id) as T.Mesh).geometry as T.BufferGeometry;
}

// Compare physical edge incidences, not vertex numbers or overlapping UVs.
function boundary(g:T.BufferGeometry){
 const p=g.attributes.position,t=g.index!.array;
 const vertices=new Map<string,number>(),keys:string[]=[],ids:number[]=[];
 const edges=new Map<number,number>();
 for(let i=0;i<p.count;i++){
   const key=[p.getX(i),p.getY(i),p.getZ(i)].join();
   if(!vertices.has(key)){vertices.set(key,keys.length);keys.push(key)}
   ids.push(vertices.get(key)!);
 }
 for(let i=0;i<t.length;i+=3)for(let j=0;j<3;j++){
   const x=ids[t[i+j]],y=ids[t[i+(j+1)%3]],h=Math.min(x,y)*p.count+Math.max(x,y);
   const used=edges.get(h);
   if(used!==undefined&&used!==Math.sign(x-y))assert.fail("edge has more than two opposing uses");
   edges.set(h,used===undefined?Math.sign(y-x):0);
 }
 const unmatched:string[]=[];
 for(const [h,n] of edges){
   if(n)unmatched.push([keys[Math.floor(h/p.count)],keys[h%p.count]].sort().join("|"));
 }
 return unmatched.sort();
}

test("display relief changes the actual depth of a planar mesh without changing reference vertices",()=>{
 const source=new T.PlaneGeometry(16,16,24,24);
 const part=byId("kidney-l");
 const single=detailSurface(source,part,{budget:faces(source),referenceFaces:faces(source)});
 assert.ok(single);
 assert.equal(faces(source),faces(single));
 const point=new T.Vector3(),out=single.attributes.position,n=single.attributes.normal;
 let displaced=0,slopes=0;
 for(let i=0;i<out.count;i++){
   assert.equal(source.attributes.position.getZ(i),0);
   if(Math.abs(out.getX(i))===8||Math.abs(out.getY(i))===8)assert.equal(out.getZ(i),0);
   if(Math.abs(out.getZ(i))>.001)displaced++;
   if(Math.abs(n.getX(i))>.001||Math.abs(n.getY(i))>.001)slopes++;
   assert.ok(Math.abs(point.fromBufferAttribute(n,i).length()-1)<1e-5);
 }
 assert.ok(displaced>350&&slopes>350);
 const again=detailSurface(source,part,{budget:faces(source),referenceFaces:faces(source)});
 assert.deepEqual(again?.attributes.position.array,out.array);
 assert.deepEqual(again?.attributes.normal.array,n.array);
 assert.equal(detailSurface(source,part,{budget:faces(source)-1}),undefined);
});

test("coincident charts stay welded and actual display surfaces produce closed, denser cutting contours",async()=>{
 for(const id of ["scaphoid-r","psoas-l","fish-muscle"]){
   const p=byId(id),spec=specimenFor(id)!;
   const base=localSpecimen(id,await load(p))!;
   const original=packMesh(base);
   const plane=sectionPlane(base,alignedCut(spec.axis,spec.at));
   const opts={budget:16800,referenceFaces:faces(base)};
   const display=detailSurface(base,p,opts)!;
   assert.ok(faces(display)>faces(base)*2&&faces(display)<=opts.budget,id);
   assert.deepEqual(boundary(display),[],id);
   const before=splitSectionGeometry(base,plane),after=splitSectionGeometry(display,plane);
   assert.ok(before&&after,id);
   assert.ok(after.cap.attributes.position.count>before.cap.attributes.position.count,id);
   assert.deepEqual(packMesh(base),original);
 }
});

test("clipped fallback retains every inherited rim edge on an oblique cut and stays in its half-space",async()=>{
 const part=byId("kidney-l"),base=await load(part);
 const plane=sectionPlane(base,{axis:"line",normal:[.57,-.45,.78],fraction:.43});
 const cut=splitShellGeometry(base,plane)!;
 for(const [sign,half] of [[1,cut.positive],[-1,cut.negative]] as const){
   const old=boundary(half);
   assert.ok(old.length>5);
   const fine=detailSurface(half,part,{plane,budget:18500,referenceFaces:faces(base)})!;
   assert.ok(faces(fine)>faces(half));
   assert.deepEqual(boundary(fine),old);
   const point=new T.Vector3(),q=fine.attributes.position;
   for(let i=0;i<q.count;i++){
     if(sign*plane.distanceToPoint(point.fromBufferAttribute(q,i))<-.0002)assert.fail("surface crossed its cap");
   }
 }
});

test("very close sheets remain separate through all subdivision levels and actual displacement",()=>{
 const a=new T.PlaneGeometry(5,5,7,7).translate(0,0,-.0005);
 const b=new T.PlaneGeometry(5,5,7,7).rotateY(Math.PI).translate(0,0,.0005);
 const base=mergeGeometries([a,b])!;
 const refined=detailSurface(base,byId("scaphoid-r"),{referenceFaces:faces(base),budget:6000})!;
 assert.ok(faces(refined)>faces(base));
 const p=refined.attributes.position;
 for(let i=0;i<p.count;i++)if(Math.abs(Math.abs(p.getZ(i))-.0005)>1e-7)assert.fail("sheet crossed clearance");
});

test("native animal coordinates, pigment and component seams survive adaptive subdivision",async()=>{
 for(const id of ["bird-primaries","fish-muscle"]){
   const part=byId(id),g=await load(part);
   prepareWildSurface(g,wildProfile(part));
   const refined=detailSurface(g,part,{budget:28200})!;
   assert.ok(faces(refined)>faces(g));
   if(id==="bird-primaries")assert.ok(refined.hasAttribute("atlasWild"));
   for(const name of ["color","atlasWild"]){
     if(!g.attributes[name])continue;
     const a=g.attributes[name],b=refined.attributes[name];
     assert.equal(a.itemSize,b.itemSize);
     assert.equal(a.normalized,b.normalized);
     assert.equal(b.count,refined.attributes.position.count);
     for(let i=0;i<a.count;i++)for(let k=0;k<a.itemSize;k++){
       if(a.getComponent(i,k)!==b.getComponent(i,k))assert.fail(id+" changed "+name);
     }
   }
 }
});

function seamStats(g:T.BufferGeometry){
 const p=g.attributes.position,n=g.attributes.normal,c=g.attributes.color,t=g.index!.array;
 const first=new Map<string,number>(),a=new T.Vector3(),b=new T.Vector3(),d=new T.Vector3();
 let split=0,abrupt=0,shadows=0,minimum=1;
 for(let i=0;i<p.count;i++){
   const key=a.fromBufferAttribute(p,i).toArray().join(",");
   const j=first.get(key);
   if(j===undefined){first.set(key,i);continue}
   split++;
   if(a.fromBufferAttribute(n,i).dot(b.fromBufferAttribute(n,j))<.999)abrupt++;
   if(Math.abs(c.getX(i)-c.getX(j))>.05)shadows++;
 }
 for(let i=0;i<t.length;i+=3){
   a.fromBufferAttribute(p,t[i]);
   b.fromBufferAttribute(p,t[i+1]).sub(a);
   d.fromBufferAttribute(p,t[i+2]).sub(a);
   b.cross(d).normalize();
   if(b.lengthSq())for(let j=i;j<i+3;j++)minimum=Math.min(minimum,b.dot(a.fromBufferAttribute(n,t[j])));
 }
 return {split,abrupt,shadows,minimum};
}

test("shared shading is continuous on bone and muscle scans without deleting charts or folding normals",async()=>{
 for(const id of ["scaphoid-r","humerus-l","psoas-l"]){
   const part=byId(id),base=await load(part),snapshot=packMesh(base);
   const old=seamStats(base);
   assert.ok(old.abrupt>20&&old.shadows>5,id);
   const fine=detailSurface(base,part,{budget:56000})!;
   const stats=seamStats(fine);
   assert.ok(stats.split>=old.split&&stats.minimum>.1,id);
   if(id==="psoas-l"){
     // Opposite facets and genuine folds are retained in this source.
     assert.ok(stats.abrupt>0&&stats.abrupt<stats.split*.15);
   }else{
     assert.equal(stats.abrupt,0,id);
     assert.equal(stats.shadows,0,id);
   }
   assert.deepEqual(boundary(fine),[]);
   assert.deepEqual(packMesh(base),snapshot);
 }
});

test("only matching coronary sinus lips share light, with no new connections",async()=>{
 const part=byId("coronary-sinus"),base=await load(part),snapshot=packMesh(base);
 const fine=detailSurface(base,part,{budget:26000})!;
 const plain=detailSurface(base,{...part,id:"unnamed-vein"},{budget:26000})!;
 assert.deepEqual(plain.index!.array,fine.index!.array);
 assert.deepEqual(plain.attributes.position.array,fine.attributes.position.array);
 assert.deepEqual(packMesh(base),snapshot);
 const p=fine.attributes.position,n=fine.attributes.normal,c=fine.attributes.color;
 const v=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3();
 const center=new T.Vector3(41.57,1215.01,83.91);
 let softened=0;
 for(let i=0;i<p.count;i++){
   assert.equal(c.getW(i),plain.attributes.color.getW(i));
   a.fromBufferAttribute(n,i);b.fromBufferAttribute(plain.attributes.normal,i);
   if(v.fromBufferAttribute(p,i).distanceToSquared(center)>9){
     assert.ok(a.equals(b));
     assert.equal(c.getX(i),plain.attributes.color.getX(i));
   }else if(a.dot(b)<.99)softened++;
 }
 assert.ok(softened>4,"the registered junction must actually be softened");
 const after=seamStats(fine),before=seamStats(plain);
 assert.ok(after.minimum>0&&after.abrupt<=before.abrupt);
 const grouped=plain.clone();
 grouped.addGroup(0,3,0);
 for(const unrelated of [plain.clone().translate(30,0,0),grouped]){
   const saved=packMesh(unrelated);
   softenVesselJoin(unrelated,part);
   assert.deepEqual(packMesh(unrelated),saved);
 }
});

test("the separately selectable aortic segments retain their exact cap geometry and independent far ends",async()=>{
 for(const id of ["ascending-aorta","aortic-arch"]){
   const part=byId(id),base=await load(part),snapshot=packMesh(base);
   const plain=detailSurface(base,{...part,id:"generic-segment"},{budget:12000})!;
   const fine=detailSurface(base,part,{budget:12000})!;
   assert.deepEqual(fine.index!.array,plain.index!.array);
   assert.deepEqual(fine.attributes.position.array,plain.attributes.position.array);
   assert.ok(seamStats(fine).minimum>0);
   assert.deepEqual(boundary(fine),[]);
   const p=fine.attributes.position,n=fine.attributes.normal,c=fine.attributes.color;
   let softened=0;
   for(let i=0;i<p.count;i++){
     const changed=Math.abs(n.getY(i)-plain.attributes.normal.getY(i));
     if(Math.abs(p.getY(i)-1281.9)>3.2||p.getZ(i)<100){
       assert.equal(changed,0);
       assert.equal(c.getX(i),plain.attributes.color.getX(i));
     }else if(changed>.06)softened++;
   }
   assert.ok(softened>100,id);
   assert.deepEqual(packMesh(base),snapshot);
 }
});

test("a local vessel footprint raises the actual wall and softly shades contact without changing the tube",()=>{
 const base=new T.PlaneGeometry(20,20,32,32),p=base.attributes.position;
 base.setAttribute("color",new T.Uint8BufferAttribute(new Uint8Array(p.count*4).fill(183),4,true));
 const tube=new T.CylinderGeometry(.65,.65,10,16,12,true).translate(0,0,.6);
 const snapshot=packMesh(base),tubeSnapshot=packMesh(tube);
 const part=byId("heart"),options={referenceFaces:faces(base),budget:faces(base)};
 const plain=detailSurface(base,part,options)!;
 const fine=detailSurface(base,part,{...options,vessels:[tube]})!;
 let risen=0,shaded=0;
 for(let i=0;i<p.count;i++){
   const dz=fine.attributes.position.getZ(i)-plain.attributes.position.getZ(i);
   const dc=plain.attributes.color.getX(i)-fine.attributes.color.getX(i);
   if(Math.abs(p.getX(i))>4||Math.abs(p.getY(i))>8){
     assert.equal(dz,0);assert.equal(dc,0);
   }
   if(dz>.0005)risen++;
   if(dc>.02)shaded++;
   assert.equal(fine.attributes.color.getW(i),plain.attributes.color.getW(i));
 }
 assert.ok(risen>30&&shaded>30);
 assert.deepEqual(packMesh(base),snapshot);
 assert.deepEqual(packMesh(tube),tubeSnapshot);
});

test("a completed heart keeps all original vessel and chamber packets while cutting its enriched closed wall",async()=>{
 const parts=Object.fromEntries(components("heart").map(id=>[id,byId(id)]));
 const originals=Object.fromEntries(await Promise.all(Object.values(parts).map(async p=>[p.id,await load(p)] as const)));
 sculptEpicardium(originals.heart,heartVessels.map(id=>originals[id]));
 const surfaces=Object.fromEntries(Object.entries(originals).map(([id,g])=>[id,packMesh(g)]));
 const {display}=prepareShells({prepare:true,compact:false,parts,surfaces});
 assert.deepEqual(Object.keys(display).sort(),Object.keys(originals).sort());
 const models=Object.fromEntries(Object.entries(display).map(([id,m])=>[id,unpackMesh(m)]));
 for(const [id,g] of Object.entries(originals)){
   assert.deepEqual(surfaces[id],packMesh(g),id);
   assert.ok(faces(models[id])>faces(g),id);
 }
 const guide=sectionPlane(originals.heart,alignedCut("y",50));
 const cut=splitCavitySection(models.heart,guide,heartCavities.map(id=>models[id]));
 assert.ok(cut);
 for(const id of heartVessels)assert.ok(splitShellGeometry(models[id],guide),id);
 const c=models.heart.attributes.color,ao=originals.heart.attributes.color;
 let warm=0,originalWarm=0;
 for(let i=0;i<c.count;i++){
   if(!(c.getX(i)>0&&c.getY(i)>0&&c.getZ(i)>0))assert.fail("invalid wall tint");
   if(c.getY(i)>1.2*c.getX(i))warm++;
   if(i<ao.count){
     if(ao.getY(i)>1.2*ao.getX(i))originalWarm++;
     if(c.getW(i)!==ao.getW(i))assert.fail("changed the original alpha");
   }
 }
 assert.ok(originalWarm>0&&Math.abs(warm/c.count-originalWarm/ao.count)<.025);
});

function candidate(id:string){
 const mesh=new T.Mesh(new T.SphereGeometry(1,12,8),new T.MeshStandardMaterial());
 return {part:byId(id),mesh,source:mesh.geometry};
}
test("the selected structure and the settled centre of a magnified view precede background details",()=>{
 const requests=["ventricle-l","heart","coronary-r","lung-r-upper","scaphoid-r","kidney-l"].map(candidate);
 const options={selected:"kidney-l",center:"scaphoid-r",software:true,show:true,overview:true};
 const plan=surfacePlan(requests,options);
 assert.deepEqual(plan.map(c=>c.request.part.id),["scaphoid-r","kidney-l","heart"]);
 assert.ok(plan.reduce((n,x)=>n+x.budget,0)<=96000);
 requests[4].mesh.visible=false;
 assert.equal(surfacePlan(requests,options)[0].request.part.id,"kidney-l");
});

test("worker publication is reversible across diagram, clipping, reactivation and stale replies",()=>{
 class WorkerStub{
   onmessage?: (e:{data:MeshPacket})=>void;
   payloads:MeshPacket[]=[];
   constructor(){instances.push(this)}
   postMessage({mesh}:{mesh:MeshPacket}){this.payloads.push(mesh)}
   terminate(){}
   deliver(n:number){this.onmessage?.({data:this.payloads[n]})}
 }
 const instances:WorkerStub[]=[];
 const prior=Object.getOwnPropertyDescriptor(globalThis,"Worker");
 Object.defineProperty(globalThis,"Worker",{value:WorkerStub,configurable:true});
 const a=candidate("scaphoid-r"),b=candidate("kidney-l");
 let list=[a],show=true;
 const queue=new Closeups(()=>paint());
 function paint(){
   queue.restore();
   return queue.update(list,{selected:list[0]?.part.id,software:false,overview:false,show});
 }
 try{
   assert.equal(paint().pending,1);
   const [worker]=instances;
   list=[b];paint();worker.deliver(0);
   assert.equal(a.mesh.geometry,a.source);
   assert.equal(b.mesh.geometry,b.source);
   assert.equal(worker.payloads.length,2);
   worker.deliver(1);
   const displayed=b.mesh.geometry;
   assert.notEqual(displayed,b.source);
   show=false;
   assert.equal(paint().count,0);
   assert.equal(b.mesh.geometry,b.source);
   show=true;
   assert.equal(paint().count,1);
   assert.equal(b.mesh.geometry,displayed);
   list=[];paint();
   assert.equal(b.mesh.geometry,b.source);
   list=[b];paint();
   assert.equal(b.mesh.geometry,displayed);
   assert.equal(worker.payloads.length,2);
   queue.release();
   assert.equal(b.mesh.geometry,b.source);
 }finally{
   queue.dispose();
   if(prior)Object.defineProperty(globalThis,"Worker",prior);
   else Reflect.deleteProperty(globalThis,"Worker");
 }
});
