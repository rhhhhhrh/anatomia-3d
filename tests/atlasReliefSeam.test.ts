import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {Catalog,type IndexData} from "../app/atlas/catalog";
import {extent} from "../app/atlas/sectionPose";
import {modelBuffers} from "../app/atlas/bundles";
import {incision} from "../app/atlas/porcine/incision";
import {Tray} from "../app/atlas/porcine/Tray";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import {seatRelief} from "../app/atlas/porcine/seamRelief";
import type {Surface} from "../app/atlas/porcine/serialSection";

const V=T.Vector3;
test("a shared seam pins the entire crossing edge, preserves the far field and never edits history",()=>{
 const g=new T.PlaneGeometry(10,1,20,2),m=new T.MeshStandardMaterial();
 const p=g.attributes.position;
 g.setAttribute("color",new T.BufferAttribute(new Float32Array(p.count*4).fill(.4),4));
 for(let i=0;i<p.count;i++)p.setZ(i,-.26);
 const s:Surface={geometry:g,material:m,label:"section",face:true,reliefPlane:new T.Plane(new V(0,0,1),0)};
 const copies:Surface[]=[],limit=new T.Plane(new V(1,0,0),-.17);
 try{
  const result=seatRelief(s,[limit],[],copies);
  assert.equal(copies.length,1);
  assert.notEqual(result.geometry,g);assert.equal(result.material,m);
  const {position,normal,color,uv}=result.geometry.attributes;
  assert.deepEqual(uv.array,g.attributes.uv.array);
  assert.deepEqual(result.geometry.index!.array,g.index!.array);
  for(let i=0;i<p.count;i++){
   assert.equal(p.getZ(i),Math.fround(-.26));
   assert.equal(g.attributes.color.getW(i),Math.fround(.4));
   const x=p.getX(i);
   if(x===0||x===.5){
     assert.ok(Math.abs(position.getZ(i))<1e-7);
     assert.equal(normal.getZ(i),1);
     assert.equal(color.getW(i),1);
   }
   if(Math.abs(x)>2)assert.equal(position.getZ(i),p.getZ(i));
  }
  const plain={...s,reliefPlane:undefined};
  assert.equal(seatRelief(plain,[limit],[],copies),plain);
  assert.equal(seatRelief(s,[new T.Plane(new V(1,0,0),40)],[],copies),s);
  assert.equal(copies.length,1);
 }finally{
  for(const c of copies)c.geometry.dispose();
  g.dispose();m.dispose();
 }
});

async function localBundle(url:string,pkg:{size:number},signal:AbortSignal){
 signal.throwIfAborted();
 const path=url.split("?")[0];
 assert.match(path,/^\/assets\/atlas\/study\/models\/[\w-]+\.glb$/);
 const bytes=readFileSync("public"+path);
 assert.equal(bytes.byteLength,pkg.size);
 return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer;
}

test("lung notch closes the oblique tip and floor junctions, retains its airway and survives a recut",async t=>{
 t.mock.method(modelBuffers,"read",localBundle);
 const stub=typeof globalThis.cancelAnimationFrame==="undefined";
 if(stub)globalThis.cancelAnimationFrame=()=>{};
 const db=new Catalog(JSON.parse(readFileSync("public/assets/atlas/study/index.json","utf8")) as IndexData);
 const tray=new Tray(),id="lung-r-upper";
 t.after(()=>{
   try{tray.dispose()}finally{if(stub)Reflect.deleteProperty(globalThis,"cancelAnimationFrame")}
 });
 assert.ok(await tray.add(new SpecimenDeck(id,db),true));
 const g=tray.current.body.surfaces.find(s=>s.primary)!.geometry;
 g.computeBoundingBox();
 const centre=g.boundingBox!.getCenter(new V()),span=g.boundingBox!.getSize(new V()).length();
 const eye=centre.clone().add(new V(0,0,span*1.5));
 const meshes=()=>tray.current.body.surfaces.map(s=>{
   const m=new T.Mesh(s.geometry,s.material);m.name=s.id??"";m.userData.face=s.face;return m;
 });
 const original=meshes();
 const ray=(v:number)=>new T.Raycaster(eye,centre.clone().add(new V(span*.097*v,0,0)).sub(eye).normalize());
 const points=[-1,-.5,0,.5,1].map(v=>ray(v).intersectObjects(original,false)[0].point);
 const initial=ray(0).intersectObjects(original,false);
 const notch=incision(points,eye,n=>extent(g,n).min,58,18);
 assert.ok(notch);
 const {cell,normal,top,depth,direction,side,length}=notch;
 assert.equal(await tray.incise(cell,true),"ok");
 const changed=tray.current.body,after=meshes();
 // Looking straight into the display is oblique to this tilted opening.
 // The mid-pixel ray exits through two meeting tip walls before the floor.
 const exit=(q:T.Vector3,dir:T.Vector3)=>Math.min(...cell.map(f=>{
   const k=f.normal.dot(dir);return k< -1e-8?-f.distanceToPoint(q)/k:Infinity;
 }));
 for(const dy of [-.01,0,.01]){
   const r=ray(0);r.ray.origin.y+=dy;
   const expected=exit(r.ray.origin,r.ray.direction);
   const first=r.intersectObjects(after,false)[0];
   assert.ok(first?.object.userData.face);
   assert.ok(initial[0].distance<first.distance&&first.distance<initial[1].distance);
   assert.ok(Math.abs(first.distance-expected)<.002);
 }
 // Probe each side of the narrow floor, including its real airway opening.
 const floor=top.clone().addScaledVector(normal,-depth);
 for(const i of [-4,-2,-1,0,2,4]){
   const q=floor.clone().addScaledVector(direction,i*.07*length);
   for(const bias of [-.997,0,.997]){
     const across=side.clone().multiplyScalar(bias<0?-1:1);
     const at=q.clone().addScaledVector(across,exit(q,across)*Math.abs(bias));
     const r=new T.Raycaster(at.addScaledVector(normal,1),normal.clone().negate());
     const first=r.intersectObjects(after,false)[0];
     if(i===-1||i===0){
       assert.equal(first.object.name,"bronchi-r");
       assert.ok(first.distance>1&&first.distance<6);
     }else{
       assert.equal(first.object.name,id);
       assert.ok(first.object.userData.face&&Math.abs(first.distance-1)<.002);
     }
   }
 }
 const old=changed.surfaces.filter(s=>s.face).map(s=>({s,coordinates:s.geometry.attributes.position.array.slice()}));
 const pivot=top.clone().addScaledVector(normal,-.25*depth);
 const plane=new T.Plane().setFromNormalAndCoplanarPoint(direction.clone().addScaledVector(normal,.1).normalize(),pivot);
 assert.ok(await tray.cut(plane,true));
 assert.equal(tray.state.items.length,2);
 for(const {body} of tray.state.items){
   let contacts=0,relief=0;
   for(const s of body.surfaces){
     const ref=s.reliefPlane;
     if(!s.face||!ref)continue;
     const p=s.geometry.attributes.position,v=new V();
     for(let i=0;i<p.count;i++){
       v.fromBufferAttribute(p,i);
       const signed=Math.min(...cell.map(f=>f.distanceToPoint(v)));
       assert.ok(signed<.0002);
       if(Math.abs(signed)<.0002&&Math.abs(plane.distanceToPoint(v))<.0002)contacts++;
       if(ref.distanceToPoint(v)<-.1)relief++;
     }
   }
   assert.ok(contacts>10&&relief>100);
 }
 tray.undo();assert.equal(tray.current.body,changed);
 for(const {s,coordinates} of old)assert.deepEqual(s.geometry.attributes.position.array,coordinates);
});
