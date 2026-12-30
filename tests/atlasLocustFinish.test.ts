import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {defaultLook,profile} from "../app/atlas/appearance";
import type {IndexData} from "../app/atlas/catalog";
import {createLighting} from "../app/atlas/softwareLight";
import {Rasterizer} from "../app/atlas/softwareRaster";
import {animalShader} from "../app/atlas/porcine/animalFinish";
import {locustFinish} from "../app/atlas/porcine/locustFinish";
import {nativeFaces} from "../app/atlas/porcine/nativeSection";
import {bisect} from "../app/atlas/porcine/serialSection";

const folder="public/assets/atlas/study/";
const db=JSON.parse(readFileSync(folder+"index.json","utf8")) as IndexData;
const parts=new Map(db.parts.filter(p=>p.species==="locust").map(p=>[p.id,p]));
const group=new GLTFLoader().parseAsync(new Uint8Array(readFileSync(folder+"models/locust.glb")).buffer,"").then(g=>g.scene);
async function item(id:string){
 const part=parts.get(id)!,look=profile(part);
 const mesh=(await group).getObjectByName(id) as T.Mesh;
 const geometry=mesh.geometry.clone() as T.BufferGeometry;
 const material=new T.MeshPhysicalMaterial({side:T.DoubleSide,vertexColors:true,color:look.pigment,roughness:look.roughness});
 material.userData.tissue=look.tissue;
 return {part,id,geometry,material,label:part.name,primary:true};
}
const ids=new Set("capsule prothorax mesothorax metathorax abdomen forelegs midlegs coxa trochanter femur tibia spines tarsus antennae eyes folded".split(" ").map(s=>"locust-"+s));

test("locust finish is confined to the intact assembly exteriors and leaves original geometry and AO untouched",async()=>{
 for(const id of parts.keys()){
  const {part,geometry:g,material:m}=await item(id);
  const {position,normal,color}=g.attributes,index=g.index,original=color.array.slice();
  const previous=m.customProgramCacheKey(),pigment=m.color.clone(),tissue=m.userData.tissue;
  locustFinish(part,g,m);
  assert.ok(g.index===index&&g.attributes.normal===normal&&g.attributes.position===position,id);
  assert.deepEqual(original,color.array,id);
  assert.ok(m.color.equals(pigment)&&m.userData.tissue===tissue,id);
  if(!ids.has(id)){
   assert.equal(m.customProgramCacheKey(),previous,id);
   assert.ok(!g.hasAttribute("atlasWild")&&g.attributes.color===color,id);
   continue;
  }
  assert.equal(animalShader(id),"");
  const {color:c,atlasWild:frame}=g.attributes;
  assert.notEqual(m.customProgramCacheKey(),previous,id);
  assert.equal(frame.count,position.count,id);
  assert.ok(frame.array.every(Number.isFinite)&&frame.array.some(v=>v!==0),id);
  let changed=0;
  for(let i=0;i<c.count;i++){
   assert.equal(c.getW(i),color.getW(i),id);
   if(Math.abs(c.getY(i)-color.getY(i))>.04)changed++;
  }
  assert.ok(changed>.35*c.count,id);
  locustFinish(part,g,m);
  assert.ok(c===g.attributes.color&&frame===g.attributes.atlasWild);
  const reopened=await item(id);
  locustFinish(part,reopened.geometry,reopened.material);
  assert.deepEqual(c.array,reopened.geometry.attributes.color.array,id);
  assert.deepEqual(frame.array,reopened.geometry.attributes.atlasWild.array,id);
 }
 const {part,geometry,material}=await item("locust-eyes");
 material.userData.cutSurface={};
 locustFinish(part,geometry,material);
 assert.ok(!geometry.hasAttribute("atlasWild"));
 delete material.userData.cutSurface;
 geometry.translate(1,0,0);
 locustFinish(part,geometry,material);
 assert.ok(!geometry.hasAttribute("atlasWild"),"unexpected eye shape");
});

test("actual native cap colour and geometry survive, clipped shells retain the intrinsic frame after a second cut",async()=>{
 const face=new T.MeshStandardMaterial({vertexColors:true});
 for(const id of ["locust-eyes","locust-tibia","locust-coxa","locust-trochanter"]){
  const s=await item(id);
  const y=s.part.center[1];
  const a=new T.Plane(new T.Vector3(0,1,0),-y);
  const b=new T.Plane(new T.Vector3(0,1,0),-y-1.037);
  const original=nativeFaces(s,a,face)!;
  locustFinish(s.part,s.geometry,s.material);
  const split=nativeFaces(s,a,face)!;
  for(const key of ["position","normal","color"]){
   assert.deepEqual(original.positive[0].geometry.getAttribute(key).array,split.positive[0].geometry.getAttribute(key).array,id);
  }
  const first=bisect([s],[],a,split.positive,split.negative)!;
  const other=nativeFaces(s,b,face)!;
  const again=bisect(first.positive,[a],b,other.positive,other.negative)!;
  for(const side of [first.negative,first.positive,again.negative,again.positive]){
   assert.ok(side.some(p=>p.face));
   for(const p of side){
    const {position,color,atlasWild:frame}=p.geometry.attributes;
    assert.equal(p.id,id);
    if(p.face){
     assert.ok(p.material===face&&!frame,id);continue;
    }
    assert.ok(p.material===s.material&&p.primary);
    assert.equal(frame.count,position.count);assert.equal(color.count,position.count);
    assert.ok(frame.array.every(Number.isFinite)&&frame.array.some(v=>v!==0));
   }
  }
 }
});

test("software rendering changes reflectance, preserving depth and silhouette including both halves of the head",async()=>{
 const size=114;
 for(const id of ["locust-eyes","locust-prothorax","locust-femur"]){
  const {part,geometry:g,material:m}=await item(id);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(28,1,.1,2000);
  scene.add(new T.Mesh(g,m));scene.updateMatrixWorld(true);
  const center=new T.Vector3(...part.center),span=Math.max(...part.size);
  camera.position.copy(center).addScaledVector(new T.Vector3(-.19,.14,2.48),span);
  camera.lookAt(center);camera.updateMatrixWorld(true);
  function draw(){
   const raster=new Rasterizer(),frame=raster.prepare(scene,camera,size,size);
   frame.surfaces.forEach((s,i)=>{raster.project(s);raster.triangles(frame,i,s.first,s.end)});
   const image=new Uint8ClampedArray(size*size*4);
   createLighting(frame,{...defaultLook,cinema:true},true)(image,0,size);
   return {image,depth:frame.layers[0].z};
  }
  const before=draw();locustFinish(part,g,m);const after=draw();
  assert.deepEqual(after.depth,before.depth,id);
  let altered=0;
  for(let j=0;j<after.depth.length;j++){
   if(!Number.isFinite(after.depth[j]))continue;
   if(Math.abs(after.image[4*j]-before.image[4*j])+Math.abs(after.image[4*j+1]-before.image[4*j+1])>4)altered++;
  }
  assert.ok(altered>300,id);
 }
});
