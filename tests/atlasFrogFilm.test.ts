import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import type {IndexData} from "../app/atlas/catalog";
import {profile} from "../app/atlas/appearance";
import {animalFinish} from "../app/atlas/porcine/animalFinish";
import {splitShellGeometry} from "../app/atlas/sectionGeometry";

import {frogFilm} from "../app/atlas/porcine/frogFilm";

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
 const m=new T.MeshPhysicalMaterial({vertexColors:true,color:look.pigment,roughness:look.roughness});
 m.userData.tissue=look.tissue;
 return {g:mesh.geometry.clone() as T.BufferGeometry,m};
}


test("native frog toes share web-edge pigment while contact shading stays separate from the cut mesh",async()=>{
 const ids=["frog-web","frog-feet","frog-hands","frog-hindlimbs","frog-forelimbs","frog-wall"];
 const parts=await Promise.all(ids.map(async id=>{
  const {g:geometry,m:material}=await read(id);
  animalFinish(id,geometry,material);
  return {id,geometry,material};
 }));
 const original=parts.map(x=>x.geometry.clone());
 frogFilm(parts);
 const {position:p,color:c}=parts[0].geometry.attributes;
 const y=(i:number)=>.2126*c.getX(i)+.7152*c.getY(i)+.0722*c.getZ(i);
 const a=new T.Vector3(),b=new T.Vector3();
 let sum=0,count=0,bias=0;
 // Compare adjoining panels at physically coincident points, on both faces.
 for(let k=0;k<p.count;k+=442)for(let i=k;i<k+442;i+=221)for(let t=0;t<17;t++){
  const row=i+t*13;
  bias+=y(row+11)-y(row+1);
  if(k%(4*442)===3*442)continue;
  assert.ok(a.fromBufferAttribute(p,row+12).distanceTo(b.fromBufferAttribute(p,row+442))<.00001);
  sum+=(y(row+12)-y(row+442))**2;
  count++;
 }
 assert.equal(count,204);
 assert.ok(Math.sqrt(sum/count)<.012);
 assert.ok(Math.abs(bias/272)<.009);
 for(const [i,{id,geometry:g,material:m}] of parts.entries()){
  const o=original[i];
  assert.deepEqual(o.index?.array,g.index?.array,id);
  for(const [name,attr] of Object.entries(o.attributes)){
   if(name!=="color"||i>2)assert.deepEqual(g.attributes[name].array,attr.array,id+" "+name);
   else for(let j=0;j<attr.count;j++)assert.equal(g.attributes.color.getW(j),attr.getW(j));
  }
  if(i!==1&&i!==2)continue;
  assert.ok(m.customProgramCacheKey().includes("frog-join"));
  const v=g.attributes.frogJoin;
  assert.equal(v.count,g.attributes.position.count);
  let touched=0;
  for(let j=0;j<v.count;j++){
   const n=a.fromBufferAttribute(v,j).length();
   assert.ok(n<=1.00001);
   if(n>.2)touched++;
  }
  assert.ok(touched>500&&touched<v.count*.7);
 }
 const foot=parts[1].geometry;
 const pair=splitShellGeometry(foot,new T.Plane(new T.Vector3(0,1,0),107));
 assert.ok(pair);
 for(const g of [pair.negative,pair.positive]){
  const {position,color,atlasWild,frogJoin}=g.attributes;
  for(const attr of [color,atlasWild,frogJoin]){
   assert.equal(attr.count,position.count);
   assert.ok(attr.array.every(Number.isFinite));
  }
 }
 const once=parts.map(x=>x.geometry.attributes.color.array.slice());
 frogFilm(parts);
 for(const [i,{geometry}] of parts.entries())assert.deepEqual(geometry.attributes.color.array,once[i]);
});
