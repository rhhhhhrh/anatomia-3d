import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import type {IndexData} from "../app/atlas/catalog";
import {defaultLook,profile} from "../app/atlas/appearance";
import {Rasterizer} from "../app/atlas/softwareRaster";
import {createLighting} from "../app/atlas/softwareLight";
import {animalFinish,animalShader} from "../app/atlas/porcine/animalFinish";
import {subtractWindows} from "../app/atlas/porcine/volumeWindow";
import {splitShellGeometry} from "../app/atlas/sectionGeometry";

const base=new URL("../public/assets/atlas/study/",import.meta.url);
const db=JSON.parse(readFileSync(new URL("index.json",base),"utf8")) as IndexData;
const catalog=new Map(db.parts.map(p=>[p.id,p]));
const models=new Map<string,Promise<T.Group>>();
async function read(id:string){
 const part=catalog.get(id)!;
 if(!models.has(part.file)){
  const bytes=readFileSync(new URL("models/"+part.file+".glb",base));
  models.set(part.file,new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer,"").then(x=>x.scene));
 }
 const model=await models.get(part.file)!;
 const mesh=model.children.find(m=>m.userData.partId===id) as T.Mesh;
 const look=profile(part);
 const m=new T.MeshStandardMaterial({vertexColors:true,color:look.pigment,roughness:look.roughness});
 m.userData.tissue=look.tissue;
 return {g:mesh.geometry.clone() as T.BufferGeometry,m};
}

test("surface finishing is limited to illustrated animal exteriors",async()=>{
 for(const id of ["frog-eye","frog-liver","frog-ventricle","fish-spine","fish-gills","bird-frame","bird-breast","bird-lungs"]){
  const {g,m}=await read(id);
  const color=g.attributes.color,material=m.toJSON();
  animalFinish(id,g,m);
  assert.equal(animalShader(id),"");
  assert.equal(g.attributes.color,color,id);
  assert.ok(!g.hasAttribute("atlasWild"),id);
  assert.deepEqual(m.toJSON(),material,id);
 }
 for(const p of db.parts)if(animalShader(p.id))assert.equal(p.source,"illustration",p.id);
});

test("real meshes keep geometry, native alpha and original shared buffers intact",async()=>{
 for(const id of ["frog-skin","frog-wall","frog-forelimbs","frog-hindlimbs","frog-web","fish-body","fish-wall",
  "fish-operculum","fish-tail","bird-body","bird-neck","bird-bib","bird-wing","bird-primaries"]){
  const {g,m}=await read(id),a=g.clone(),source=g.attributes.color;
  const tissue=m.userData.tissue;
  animalFinish(id,g,m);
  assert.ok(animalShader(id).length>0,id);
  const c=g.attributes.color,frame=g.attributes.atlasWild;
  assert.equal(frame.itemSize,4,id);assert.equal(frame.count,c.count,id);
  assert.ok(frame.array.every(Number.isFinite),id);
  assert.deepEqual(source.array,a.attributes.color.array,id);
  assert.deepEqual(g.index!.array,a.index!.array,id);
  for(const key of ["position","normal"])assert.deepEqual(g.attributes[key].array,a.attributes[key].array,id);
  assert.equal(m.userData.tissue,tissue,id);
  assert.equal(m.vertexColors,true,id);
  assert.ok(m.roughness>.24&&m.roughness<.8,id);
  let low=1,high=0;
  for(let i=0;i<c.count;i++){
   assert.equal(c.getW(i),source.getW(i),id);
   const r=c.getX(i),b=c.getZ(i),v=r+b;
   assert.ok(Number.isFinite(v)&&r>=0&&r<=1&&b>=0&&b<=1,id);
   if(v>.02){low=Math.min(low,r/v);high=Math.max(high,r/v)}
  }
  assert.ok(high-low>.006,id+" has no hue variation");
  animalFinish(id,g,m);
  assert.equal(g.attributes.color,c,id);
  assert.equal(g.attributes.atlasWild,frame,id);
  g.dispose();m.dispose();
 }
});

test("frog belly and dorsal colours differ in software without recolouring the recessed lining",async()=>{
 for(const id of ["frog-wall","frog-skin"]){
  const {g,m}=await read(id);
  const source=g.attributes.color,pigment=m.color.clone();
  animalFinish(id,g,m);
  const c=g.attributes.color,frame=g.attributes.atlasWild;
  let inside=0,dorsal=0,belly=0,nBack=0,nFront=0;
  for(let i=0;i<c.count;i++){
   if(frame.getW(i)===0){
    assert.ok(Math.abs(c.getY(i)-source.getY(i)*pigment.g)<.003,id);inside++;
   }else if(frame.getW(i)===1){
    if(frame.getZ(i)<-.5){nBack++;dorsal+=c.getY(i)}
    if(frame.getZ(i)>.65){nFront++;belly+=c.getY(i)}
   }
  }
  assert.ok(inside>500&&nFront>500,id);
  if(id==="frog-skin")assert.ok(nBack>500&&belly/nFront>dorsal/nBack*1.25);
 }
});

test("colour and local coordinates survive a cut, recut and local sample",async()=>{
 const id="fish-wall",{g,m}=await read(id);
 animalFinish(id,g,m);
 const x=new T.Plane(new T.Vector3(1,0,0),15.21),y=new T.Plane(new T.Vector3(0,1,0),2.32);
 const a=splitShellGeometry(g,x)!;
 const b=splitShellGeometry(a.positive,y)!;
 const pocket=[new T.Plane(new T.Vector3(1,0,0),-8.3),new T.Plane(new T.Vector3(-1,0,0),28.7),
   new T.Plane(new T.Vector3(0,1,0),-9.2),new T.Plane(new T.Vector3(0,-1,0),22.6)];
 const after=subtractWindows([{geometry:b.positive,material:m,id,label:"test"}],[pocket]);
 assert.equal(after.length,1);
 const clipped=after[0].geometry;
 assert.notEqual(clipped.index!.count,b.positive.index!.count);
 for(const g of [a.negative,a.positive,b.negative,b.positive,clipped]){
  const c=g.attributes.color,frame=g.attributes.atlasWild,n=g.attributes.position.count;
  assert.ok(n>64);assert.equal(c.count,n);assert.equal(frame.count,n);
  assert.ok(c.array.every(Number.isFinite)&&frame.array.every(Number.isFinite));
  assert.ok(frame.array.some(v=>v>1),"convex scale coordinates missing");
 }
 const second=await read(id);
 animalFinish(id,second.g,second.m);
 assert.deepEqual(second.g.attributes.color.array,g.attributes.color.array,"reopened sample");
});

test("software lighting resolves new pigments with identical projected depth and silhouette",async()=>{
 const size=128;
 for(const id of ["frog-skin","fish-wall","bird-body"]){
  const {g,m}=await read(id);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(32,1,.1,1500);
  const mesh=new T.Mesh(g,m);
  m.side=T.DoubleSide;
  scene.add(mesh);scene.updateMatrixWorld(true);
  const part=catalog.get(id)!;
  camera.focus=2.1*Math.max(...part.size);
  const center=new T.Vector3(...part.center);
  camera.position.copy(center);camera.position.z+=id==="frog-skin"?-camera.focus:camera.focus;
  camera.lookAt(center);camera.updateMatrixWorld(true);
  function render(){
   const raster=new Rasterizer(),frame=raster.prepare(scene,camera,size,size);
   frame.surfaces.forEach((s,i)=>{raster.project(s);raster.triangles(frame,i,s.first,s.end)});
   const image=new Uint8ClampedArray(size*size*4);
   createLighting(frame,{...defaultLook,cinema:true},true)(image,0,size);
   return {depth:frame.layers[0].z,image};
  }
  const before=render();
  animalFinish(id,g,m);
  const after=render();
  assert.deepEqual(after.depth,before.depth,id);
  let changed=0;
  for(let i=0;i<after.depth.length;i++){
   if(!Number.isFinite(after.depth[i]))continue;
   const p=i*4;
   if(Math.abs(before.image[p]-after.image[p])+Math.abs(before.image[p+2]-after.image[p+2])>4)changed++;
  }
  assert.ok(changed>300,id+" has no visible pigment change");
 }
});

test("the native wall and undersides vary in pigment, not only baked light and shadow",async()=>{
 for(const id of ["frog-wall","frog-forelimbs","frog-hindlimbs"]){
  const {g,m}=await read(id),original=g.attributes.color;
  animalFinish(id,g,m);
  const {atlasWild:local,color}=g.attributes;
  const warmth:number[]=[],specks:number[]=[];
  for(let i=0;i<local.count;i++){
   if(local.getW(i)<.997||local.getZ(i)<.72||original.getY(i)<.4)continue;
   const r=color.getX(i)/original.getX(i);
   const b=color.getZ(i)/original.getZ(i);
   const green=color.getY(i)/original.getY(i);
   warmth.push((r-green)/(r+green));
   specks.push((r+green+b)/3);
  }
  const spread=(data:number[])=>{
   data.sort((a,b)=>a-b);
   return data[Math.floor(.94*data.length)]-data[Math.floor(.06*data.length)];
  };
  assert.ok(warmth.length>100,id);
  assert.ok(spread(warmth)>.021,id+" lost its warmer translucent colour");
  assert.ok(spread(specks)>.057,id+" lost its local pigment");
 }
});

test("curved skin and its intrinsic coordinates remain continuous across the two new rims",async()=>{
 const id="frog-hindlimbs",{g,m}=await read(id);
 animalFinish(id,g,m);
 const plane=new T.Plane(new T.Vector3(1,.14,.036).normalize(),-42.1);
 const pair=splitShellGeometry(g,plane)!;
 assert.ok(pair);
 const point=new T.Vector3();
 function edge(geometry:T.BufferGeometry){
  const {position,color,atlasWild}=geometry.attributes,rim=new Map<string,number[]>();
  assert.equal(atlasWild.count,position.count);
  assert.equal(color.count,position.count);
  for(let i=0;i<position.count;i++){
   point.fromBufferAttribute(position,i);
   if(Math.abs(plane.distanceToPoint(point))>.000025)continue;
   const k=point.toArray().map(v=>Math.round(v*1000)).join("/");
   rim.set(k,[color.getX(i),color.getY(i),color.getZ(i),color.getW(i),
    atlasWild.getX(i),atlasWild.getY(i),atlasWild.getZ(i),atlasWild.getW(i)]);
  }
  return rim;
 }
 const a=edge(pair.positive),b=edge(pair.negative);
 assert.ok(a.size>40);
 assert.equal(a.size,b.size);
 for(const [key,attrs] of a){
  const reverse=b.get(key);
  assert.ok(reverse);
  assert.ok(attrs.every((v,i)=>Number.isFinite(v)&&Math.abs(v-reverse[i])<.00005));
 }
});

test("reopening the three exteriors rebuilds the same rest-space pigments and coat",async()=>{
 for(const id of ["frog-hands","frog-feet","frog-forelimbs","frog-hindlimbs","frog-web",
   "fish-operculum","fish-pectoral","fish-wall","bird-bib","bird-primaries","bird-body"]){
  const a=await read(id),b=await read(id);
  for(const {g,m} of [a,b])animalFinish(id,g,m);
  for(const field of ["atlasWild","color"]){
   assert.deepEqual(a.g.attributes[field].array,b.g.attributes[field].array,id);
  }
  const {animalCoat,animalCoatRoughness}=a.m.userData;
  assert.ok(animalCoat>0&&animalCoat<.27&&animalCoatRoughness>.20,id);
  assert.equal(animalCoat,b.m.userData.animalCoat,id);
  assert.equal(animalCoatRoughness,b.m.userData.animalCoatRoughness,id);
 }
});
