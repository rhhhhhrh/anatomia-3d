import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {modelBuffers} from "../app/atlas/bundles";
import {Catalog,type IndexData} from "../app/atlas/catalog";
import {extent} from "../app/atlas/sectionPose";
import {cutEdge} from "../app/atlas/porcine/cutEdge";
import {incision} from "../app/atlas/porcine/incision";
import {seatRim,type RimPoint} from "../app/atlas/porcine/rimSeat";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import type {Surface} from "../app/atlas/porcine/serialSection";

const V=T.Vector3,db=new Catalog(JSON.parse(readFileSync("public/assets/atlas/study/index.json","utf8")) as IndexData);

test("the rolled shoulder samples retained triangles and rejects an unrelated layer",()=>{
 const geometry=new T.PlaneGeometry(4,4,3,4);
 const material=new T.MeshStandardMaterial({color:0x934935});
 const p=geometry.attributes.position;
 const c=new T.Float32BufferAttribute(new Float32Array(3*p.count),3);
 for(let i=0;i<p.count;i++){
  p.setZ(i,1-.24*p.getX(i));
  c.setXYZ(i,.5+.1*p.getX(i),.75,.54);
 }
 geometry.setAttribute("color",c);geometry.computeVertexNormals();
 const s={id:"kidney-l",primary:true,label:"shell",geometry,material};
 const b={up:new V(0,0,1),across:new V(1,0,0),along:new V(0,1,0),center:new V(),reach:1,eps:1e-5};
 const points=():RimPoint[]=>[-1,0,1].map(y=>({p:new V(.3,y,.928),n:new V(0,0,1),
  color:new T.Color(),cross:.3,height:.928,span:.44}));
 const rows=points();
 seatRim(s,b,[new Array(rows.length),rows]);
 for(const {seat} of rows){
  assert.ok(seat);
  assert.ok(Math.abs(seat.tilt-.24)<1e-5);
  assert.ok(Math.abs(seat.tint.r/material.color.r-(.53+.1*seat.offset))<1e-5);
  assert.ok(seat.normal.dot(new V(.24,0,1).normalize())>.9999);
 }
 const shifted=points();
 geometry.translate(0,0,.7);
 seatRim(s,b,[new Array(shifted.length),shifted]);
 assert.ok(shifted.every(v=>!v.seat));
});

for(const id of ["heart","kidney-l"])test(id+" rolls contact the retained surface and leave the central opening clear",async()=>{
 const deck=new SpecimenDeck(id,db),read=modelBuffers.read,cancel=globalThis.cancelAnimationFrame;
 const trash:Surface[]=[],decor:Surface[]=[];
 globalThis.cancelAnimationFrame??=()=>{};
 modelBuffers.read=async url=>{
  const path=url.split("?")[0];
  assert.match(path,/^\/assets\/atlas\/study\/models\/[\w-]+\.glb$/);
  return new Uint8Array(readFileSync("public"+path)).buffer;
 };
 try{
  const {surfaces}=await deck.load(true),g=surfaces.find(s=>s.primary)!.geometry;
  g.computeBoundingBox();
  const span=g.boundingBox!.getSize(new V()).length();
  const center=id==="heart"?new V(37.27,1200.23,171.44):g.boundingBox!.getCenter(new V());
  const eye=id==="heart"?new V(69.71,1129.35,315.74):center.clone().add(new V(0,0,span*1.5));
  const axis=new V().crossVectors(new V(0,1,0),eye.clone().sub(center)).normalize();
  const meshes=surfaces.map(s=>new T.Mesh(s.geometry,s.material));
  const points=[-1,-.5,0,.5,1].map(t=>{
   const point=center.clone().addScaledVector(axis,.097*span*t);
   return new T.Raycaster(eye,point.sub(eye).normalize()).intersectObjects(meshes,false)[0].point;
  });
  const plan=incision(points,eye,n=>extent(g,n).min,58,18)!;
  const pieces=await deck.sample(surfaces,[],[],plan.cell,true,()=>{},new AbortController().signal);
  assert.ok(pieces);
  trash.push(...pieces.remainder,...pieces.sample);
  const shell=pieces.remainder.find(s=>s.primary&&s.id===id)!;
  const original=shell.geometry.clone(),surface=new T.Mesh(shell.geometry,shell.material);
  const linings=pieces.remainder.filter(s=>s.material.userData.lining);
  assert.ok(linings.length);
  for(const compact of [true,false]){
   const edges=cutEdge(pieces.remainder,[plan.cell],compact);
   assert.ok(edges.length);decor.push(...edges);
   const mid=new T.Raycaster(eye,center.clone().sub(eye).normalize());
   const edge=edges.find(s=>s.id===id)!;
   assert.ok(edge&&!edge.face&&!edge.primary);
   assert.equal(mid.intersectObject(new T.Mesh(edge.geometry,edge.material)).length,0);
   const {position,normal,rimFrame}=edge.geometry.attributes;
   const shoulder:number[]=[];
   for(let i=0;i<position.count;i++){
    if(rimFrame.getW(i)>.5&&rimFrame.getZ(i)>.25&&rimFrame.getZ(i)<.28)shoulder.push(i);
   }
   assert.ok(shoulder.length>15);
   let aligned=0,total=0;
   for(let j=0;j<shoulder.length;j+=Math.ceil(shoulder.length/17)){
    const i=shoulder[j],pos=new V().fromBufferAttribute(position,i);
    const camera=pos.clone().addScaledVector(plan.normal,plan.half*.33);
    const hit=new T.Raycaster(camera,plan.normal.clone().negate()).intersectObject(surface,false)[0];
    const n=new V().fromBufferAttribute(normal,i);
    if(hit?.normal&&hit.point.distanceTo(pos)<.044*plan.half&&n.dot(hit.normal)>.945)aligned++;
    total++;
   }
   assert.ok(aligned>.79*total,id+" aligned "+aligned+"/"+total);
   const shader={...T.ShaderLib.physical,uniforms:{}};
   edge.material.onBeforeCompile(shader as Parameters<typeof edge.material.onBeforeCompile>[0],{} as T.WebGLRenderer);
   assert.match(shader.fragmentShader,/vec3 rimField/);
   assert.doesNotMatch(shader.fragmentShader,/dFdx\(fiberHeight\)|gl_FragCoord/);
  }
  for(const name of ["position","color","normal"])assert.deepEqual(shell.geometry.attributes[name].array,original.attributes[name].array);
  assert.deepEqual(shell.geometry.index!.array,original.index!.array);
 }finally{
  for(const s of trash)s.geometry.dispose();
  for(const s of decor){s.geometry.dispose();s.material.dispose()}
  deck.dispose();modelBuffers.read=read;globalThis.cancelAnimationFrame=cancel;
 }
});
