import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {defaultLook,profile} from "../app/atlas/appearance";
import type {IndexData} from "../app/atlas/catalog";
import {Rasterizer} from "../app/atlas/softwareRaster";
import {createLighting} from "../app/atlas/softwareLight";
import {sectionPlane} from "../app/atlas/sectionPose";
import {nativeFaces} from "../app/atlas/porcine/nativeSection";
import {bisect,type Surface} from "../app/atlas/porcine/serialSection";
import {splitWindow} from "../app/atlas/porcine/volumeWindow";
import {visceralSurface,visceralCap,visceralShader} from "../app/atlas/porcine/visceralFinish";

const base="public/assets/atlas/study/";
const db=JSON.parse(readFileSync(base+"index.json","utf8")) as IndexData;
const catalog=new Map(db.parts.map(p=>[p.id,p]));
const models=new Map<string,Promise<T.Group>>();
const V=T.Vector3;
async function fresh(id:string){
 const part=catalog.get(id)!;
 if(!models.has(part.file)){
  const raw=readFileSync(base+"models/"+part.file+".glb");
  models.set(part.file,new GLTFLoader().parseAsync(new Uint8Array(raw).buffer,"").then(g=>g.scene));
 }
 const model=await models.get(part.file)!;
 const mesh=model.children.find(m=>m.userData.partId===id) as T.Mesh;
 const look=profile(part);
 const material=new T.MeshStandardMaterial({vertexColors:true,color:look.pigment,roughness:look.roughness,side:T.DoubleSide});
 material.userData.tissue=look.tissue;
 return {id,label:part.name,geometry:mesh.geometry.clone() as T.BufferGeometry,material,primary:true};
}
const paint=new T.MeshPhysicalMaterial({side:T.DoubleSide,vertexColors:true});
function faces(source:Surface,plane:T.Plane){
 const result=nativeFaces(source,plane,paint)!;
 assert.ok(result?.positive.length&&result.negative.length);
 for(const side of [...result.positive,...result.negative]){
  if(!side.geometry.hasAttribute("visceralDepth"))visceralCap(source,side.geometry);
 }
 return result;
}
test("visceral material does not override exteriors, human anatomy or dedicated maps",async()=>{
 for(const id of ["frog-skin","frog-wall","frog-eye","bird-body","fish-body","scaphoid-r"]){
  const {geometry:g,material:m}=await fresh(id);
  const c=g.attributes.color,old=m.toJSON();
  visceralSurface(id,g,m);
  assert.equal(c,g.attributes.color,id);
  assert.deepEqual(m.toJSON(),old,id);
  const physical=new T.MeshPhysicalMaterial(),key=physical.customProgramCacheKey();
  visceralShader(id,true,physical);
  assert.equal(physical.customProgramCacheKey(),key,id);
 }
 const detail=new T.MeshPhysicalMaterial();
 detail.userData.cutSurface={width:8,height:8};
 const key=detail.customProgramCacheKey();
 visceralShader("frog-spleen",true,detail);
 assert.equal(detail.customProgramCacheKey(),key);
});
test("the native GLB keeps AO, alpha, index and coordinates and can be rebuilt deterministically",async()=>{
 for(const id of ["frog-stomach","frog-liver","frog-lung-r","frog-ventricle","fish-bladder","bird-liver","bird-proventriculus","worm-crop","locust-midgut"]){
  const {geometry:g,material:m}=await fresh(id);
  const before=g.clone(),raw=g.attributes.color;
  const tissue=m.userData.tissue;
  visceralSurface(id,g,m);
  const c=g.attributes.color;
  assert.notEqual(c,raw,id);
  assert.deepEqual(raw.array,before.attributes.color.array,id);
  assert.deepEqual(g.attributes.position.array,before.attributes.position.array,id);
  assert.deepEqual(g.attributes.normal.array,before.attributes.normal.array,id);
  assert.deepEqual(g.index!.array,before.index!.array,id);
  assert.equal(tissue,m.userData.tissue,id);
  const ratios=new Set<number>();
  for(let i=0;i<c.count;i++){
   if(c.itemSize===4)assert.equal(c.getW(i),raw.getW(i),id);
   if(raw.getX(i)>.07)ratios.add(Math.round(100*c.getX(i)/raw.getX(i)));
  }
  assert.ok(ratios.size>4,id);
  const second=await fresh(id);
  visceralSurface(id,second.geometry,second.material);
  assert.deepEqual(second.geometry.attributes.color.array,c.array,id);
  assert.equal(second.material.color.getHex(),m.color.getHex(),id);
 }
});
test("both section faces have matching distances to the real outer surface and stay planar",async()=>{
 for(const id of ["frog-stomach","frog-ventricle","fish-esophagus","bird-proventriculus","worm-crop","locust-midgut"]){
  const source=await fresh(id);
  visceralSurface(id,source.geometry,source.material);
  const p=sectionPlane(source.geometry,{axis:"line",normal:[.23,-.12,1],fraction:.54});
  const pair=faces(source,p),a=pair.positive[0].geometry,b=pair.negative[0].geometry;
  for(const key of ["position","color","visceralDepth"]){
   assert.deepEqual(a.attributes[key].array,b.attributes[key].array,id);
   assert.notEqual(a.attributes[key].array.buffer,b.attributes[key].array.buffer,id);
  }
  const {color,position,visceralDepth:d}=a.attributes;
  let near=0,far=0,rim=0,core=0;
  const q=new V();
  for(let i=0;i<d.count;i++){
   assert.ok(Math.abs(p.distanceToPoint(q.fromBufferAttribute(position,i)))<.0002,id);
   assert.ok(d.getX(i)>=0&&d.getX(i)<=1,id);
   if(d.getX(i)<.015){near++;rim+=color.getY(i)}
   if(d.getX(i)>.8){far++;core+=color.getY(i)}
  }
  assert.ok(near>10,id);
  if(id==="worm-crop"){
   // Thin-walled geometry: even the middle of the ring is near a real
   // outer or inner surface. This section should not acquire a thick core.
   const deepest=Math.max(...d.array);
   assert.ok(deepest>.12&&deepest<.4,id);
  }else{
   assert.ok(far>10,id);
   assert.ok(rim/near>core/far*1.08,id);
  }
  // Check the acceleration structure against an independent walk over
  // all original shell triangles, including the thin-walled model.
  const box=new T.Box3().setFromBufferAttribute(source.geometry.attributes.position as T.BufferAttribute);
  const dims=box.getSize(new V()).toArray();
  const reach=Math.min(.074*Math.max(...dims),.185*Math.min(...dims));
  const raw=source.geometry.attributes.position,indices=source.geometry.index!;
  const tri=new T.Triangle(),nearest=new V();
  for(let i=0;i<d.count;i+=Math.ceil(d.count/11)){
   q.fromBufferAttribute(position,i);
   let dist=reach;
   for(let j=0;j<indices.count;j+=3){
    tri.a.fromBufferAttribute(raw,indices.getX(j));
    tri.b.fromBufferAttribute(raw,indices.getX(j+1));
    tri.c.fromBufferAttribute(raw,indices.getX(j+2));
    dist=Math.min(dist,tri.closestPointToPoint(q,nearest).distanceTo(q));
   }
   assert.ok(Math.abs(d.getX(i)-dist/reach)<.00002,id);
  }
  const second=faces(source,p);
  assert.deepEqual(second.positive[0].geometry.attributes.color.array,color.array);
 }
});
test("an interior sample inherits cut coordinates, without a false edge on the floor, also after recutting",async()=>{
 const source=await fresh("frog-stomach");
 visceralSurface(source.id,source.geometry,source.material);
 const center=new V(18,-6,1.35);
 const cell=Array.from({length:8},(_,i)=>{
  const angle=i*Math.PI*.25,n=new V(Math.cos(angle),Math.sin(angle),0);
  return new T.Plane(n,2.3-n.dot(center));
 });
 const floor=new T.Plane(new V(0,0,1),-center.z);
 cell.push(floor);
 const sample=splitWindow([source],[],[],cell,cell.map(p=>faces(source,p)))!;
 assert.ok(sample?.sample.length);
 const layer=sample.sample.find(s=>s.face&&Array.from({length:s.geometry.attributes.position.count},(_,i)=>
  Math.abs(s.geometry.attributes.position.getZ(i)-center.z)<.0001).every(Boolean));
 assert.ok(layer);
 assert.ok(layer.geometry.attributes.visceralDepth.array.every(v=>v>.72));
 const cross=new T.Plane(new V(1,0,0),-center.x);
 const side=faces(source,cross);
 const recut=bisect(sample.sample,cell,cross,side.positive,side.negative)!;
 for(const s of [...recut.positive,...recut.negative]){
  if(!s.face)continue;
  const {position,color,visceralDepth}=s.geometry.attributes;
  assert.ok(visceralDepth.count===position.count&&color.count===position.count);
  assert.ok(visceralDepth.array.every(Number.isFinite));
 }
});
test("the actual software renderer retains a visible shift from the outer rim to the cut core",async()=>{
 const source=await fresh("frog-stomach");
 visceralSurface(source.id,source.geometry,source.material);
 const p=new T.Plane(new V(0,0,1),-1.35);
 const cap=faces(source,p).negative[0].geometry;
 const size=208,scene=new T.Scene(),camera=new T.OrthographicCamera(-7,7,7,-7,.01,100);
 const center=new V(18,-6,1.35);
 camera.position.copy(center).add(new V(0,0,28));camera.lookAt(center);camera.updateMatrixWorld(true);
 scene.add(new T.Mesh(cap,paint));scene.updateMatrixWorld(true);
 const raster=new Rasterizer(),frame=raster.prepare(scene,camera,size,size);
 frame.surfaces.forEach((s,i)=>{raster.project(s);raster.triangles(frame,i,s.first,s.end)});
 const image=new Uint8ClampedArray(size*size*4);
 createLighting(frame,{...defaultLook,cinema:true},true)(image,0,size);
 const lit:number[]=[];
 for(let x=0;x<size;x++){
  const i=x+size*size/2;
  if(Number.isFinite(frame.layers[0].z[i]))lit.push(image[4*i+1]);
 }
 assert.ok(lit.length>100);
 const mean=(a:number[])=>a.reduce((sum,v)=>sum+v,0)/a.length;
 assert.ok(mean(lit.slice(0,6).concat(lit.slice(-6)))>mean(lit.slice(40,-40))+6);
});

test("separate organs keep one source for exterior colour even after rebuilding only one side",()=>{
 const intact=new T.SphereGeometry(2,20,16).scale(1.7,.81,1.12);
 const position=intact.attributes.position;
 const colour=new T.Float32BufferAttribute(new Float32Array(position.count*4).fill(.71),4);
 intact.setAttribute("color",colour);
 for(const id of ["bird-liver","frog-kidneys","kidney-l","lung-r-upper","worm-gut-wall"]){
  const mat=new T.MeshPhysicalMaterial({color:0xb55b4a,vertexColors:true});
  const key=mat.customProgramCacheKey(),g=intact.clone();
  visceralSurface(id,g,mat,intact);visceralShader(id,false,mat);
  const finish=mat.customProgramCacheKey(),tint=mat.color.clone();
  assert.notEqual(finish,key,id);
  const side=new T.BufferGeometry(),begin=123,len=41;
  side.setAttribute("position",new T.Float32BufferAttribute(position.array.slice(begin*3,(begin+len)*3),3));
  side.setAttribute("color",new T.Float32BufferAttribute(colour.array.slice(begin*4,(begin+len)*4),4));
  for(let i=0;i<2;i++){
   visceralSurface(id,side,mat,intact);visceralShader(id,false,mat);
   assert.equal(mat.customProgramCacheKey(),finish);
   assert.ok(tint.equals(mat.color));assert.equal(side.attributes.color.getW(0),colour.getW(0));
   assert.deepEqual(side.attributes.color.array,g.attributes.color.array.slice(begin*4,(begin+len)*4));
  }
  const shader={...T.ShaderLib.physical,uniforms:{}};
  mat.onBeforeCompile(shader as unknown as Parameters<typeof mat.onBeforeCompile>[0],{} as T.WebGLRenderer);
  assert.match(shader.fragmentShader,/visceralResponse/);
  assert.match(shader.fragmentShader,/clearcoatNormal=normalize/);
  assert.ok(!shader.vertexShader.includes("attribute float visceralDepth;"));
  mat.dispose();g.dispose();side.dispose();
 }
 assert.ok(colour.array.every(x=>x===Math.fround(.71)));
 intact.dispose();
});
