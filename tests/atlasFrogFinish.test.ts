import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {Catalog,type IndexData} from "../app/atlas/catalog";
import {defaultLook,profile} from "../app/atlas/appearance";
import {Rasterizer} from "../app/atlas/softwareRaster";
import {createLighting} from "../app/atlas/softwareLight";
import {animalFinish,animalLining} from "../app/atlas/porcine/animalFinish";
import {modelBuffers} from "../app/atlas/bundles";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import type {Surface} from "../app/atlas/porcine/serialSection";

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

test("the return surface is separate from the immutable illustrated exterior and the native alpha",async()=>{
 for(const id of ["frog-wall","frog-skin","frog-hindlimbs","fish-wall"]){
  const {g,m}=await read(id),source=g.attributes.color,original=source.array.slice();
  animalLining(id,g);
  assert.deepEqual(source.array,original);
  animalFinish(id,g,m);
  const {color,atlasWild}=g.attributes,stored=color.clone();
  const keep=["position","normal","atlasWild"].map(name=>g.attributes[name].array.slice());
  animalLining(id,g);
  assert.deepEqual(source.array,original);
  ["position","normal","atlasWild"].forEach((name,i)=>assert.deepEqual(g.attributes[name].array,keep[i],name));
  if(id==="frog-hindlimbs"||id==="fish-wall"){
   assert.deepEqual(color.array,stored.array,id);
  }else{
   let n=0,warm=0;
   const values:number[]=[];
   for(let i=0;i<color.count;i++){
    assert.equal(color.getW(i),stored.getW(i));
    if(atlasWild.getW(i)===1){
     for(let c=0;c<3;c++)assert.equal(color.getComponent(i,c),stored.getComponent(i,c));
    }else if(atlasWild.getW(i)===0){
     n++;
     const r=color.getX(i),g=color.getY(i),b=color.getZ(i);
     if(r>g&&g>b)warm++;
     values.push((r-g)/Math.max(.001,r+g));
    }
   }
   assert.ok(n>1000&&warm>.95*n,id);
   values.sort((a,b)=>a-b);
   assert.ok(values[Math.floor(.9*n)]-values[Math.floor(.1*n)]>.07,id+" missing pigment variation");
  }
  const done=color.array.slice();
  animalLining(id,g);
  assert.deepEqual(color.array,done);
  g.dispose();m.dispose();
 }
});

test("the lifted wall is visibly different in CPU lighting with identical silhouettes and depths",async()=>{
 const id="frog-wall",{g,m}=await read(id);
 animalFinish(id,g,m);
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(31,1,.1,400),size=132;
 cam.position.set(0,-6,-161);cam.lookAt(0,-6,12);cam.updateMatrixWorld(true);
 m.side=T.DoubleSide;
 scene.add(new T.Mesh(g,m));scene.updateMatrixWorld(true);
 function view(){
  const raster=new Rasterizer(),frame=raster.prepare(scene,cam,size,size);
  frame.surfaces.forEach((s,i)=>{raster.project(s);raster.triangles(frame,i,s.first,s.end)});
  const image=new Uint8ClampedArray(size*size*4);
  createLighting(frame,{...defaultLook,cinema:true},true)(image,0,size);
  const depth=frame.layers[0].z.slice();
  raster.dispose();
  return {image,depth};
 }
 const a=view();
 animalLining(id,g);
 const b=view();
 assert.deepEqual(a.depth,b.depth);
 let changed=0;
 for(let k=0;k<a.image.length;k+=4)
  if(Math.abs(a.image[k+1]-b.image[k+1])>10)changed++;
 assert.ok(changed>1000);
 g.dispose();m.dispose();
});

test("assembled wall keeps pigment and rest frame through extraction, through-hole reslice and reload",async()=>{
 const deck=new SpecimenDeck("frog",new Catalog(db));
 const saved=modelBuffers.read;
 const trash:Surface[]=[];
 const v=T.Vector3;
 modelBuffers.read=async(url)=>{
  const asset=url.split("?")[0];
  assert.match(asset,/^\/assets\/atlas\/study\/models\/frog-[\w-]+\.glb$/);
  return new Uint8Array(readFileSync(new URL("models/"+asset.split("/").at(-1),base))).buffer;
 };
 try{
  const packet=await deck.load(true),wall=packet.surfaces.filter(s=>s.id==="frog-wall");
  assert.equal(wall.length,1);
  const source=wall[0],g=source.geometry;
  const {g:copy,m}=await read("frog-wall");
  animalFinish("frog-wall",copy,m);animalLining("frog-wall",copy);
  for(const field of ["position","normal","color","atlasWild"])
   assert.deepEqual(g.attributes[field].array,copy.attributes[field].array,field);
  const cell=Array.from({length:8},(_,i)=>{
   const a=i*Math.PI/4,n=new v(Math.cos(a),Math.sin(a),0);
   return new T.Plane(n,16+4*n.y);
  });
  cell.push(new T.Plane(new v(0,0,1),-2));
  const cut=await deck.sample(wall,[],[],cell,true,()=>{},new AbortController().signal);
  assert.ok(cut);
  trash.push(...cut.sample,...cut.remainder);
  const plane=new T.Plane(new v(1,.14,.036).normalize(),-2.17);
  const pair=await deck.divide(cut.remainder,[],plane,true,[cell]);
  assert.ok(pair);
  trash.push(...pair.positive,...pair.negative);
  for(const group of [cut.sample,cut.remainder,pair.positive,pair.negative]){
   assert.ok(group.some(s=>s.face));
   assert.ok(group.some(s=>s.primary));
   for(const s of group){
    assert.equal(s.id,source.id);
    const {position,atlasWild,color}=s.geometry.attributes;
    assert.equal(color.count,position.count);
    assert.ok(color.array.every(Number.isFinite));
    if(s.face){
     assert.equal(atlasWild,undefined);
     assert.notEqual(s.material,source.material);
    }else{
     assert.equal(s.material,source.material);assert.equal(s.label,source.label);
     assert.equal(atlasWild.count,position.count);assert.ok(atlasWild.array.every(Number.isFinite));
     let rose=0,pale=0;
     for(let i=0;i<position.count;i++){
      if(atlasWild.getW(i)<.01&&color.getX(i)>color.getY(i))rose++;
      if(atlasWild.getW(i)>.99)pale++;
     }
     assert.ok(rose>30&&pale>30,"lost one side of the original wall");
    }
   }
  }
  assert.deepEqual(g.attributes.color.array,copy.attributes.color.array);
  copy.dispose();m.dispose();
 }finally{
  modelBuffers.read=saved;
  for(const s of trash)s.geometry.dispose();
  deck.dispose();
 }
});
