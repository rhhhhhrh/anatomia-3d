import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {Catalog,type IndexData} from "../app/atlas/catalog";
import {profile} from "../app/atlas/appearance";
import {assemblies} from "../app/atlas/porcine/assemblyCatalog";
import {nativeFaces} from "../app/atlas/porcine/nativeSection";
import {bisect} from "../app/atlas/porcine/serialSection";
import {visceralShader,visceralSurface} from "../app/atlas/porcine/visceralFinish";
import {wormFinish} from "../app/atlas/porcine/wormFinish";

const folder="public/assets/atlas/study/";
const db=new Catalog(JSON.parse(readFileSync(folder+"index.json","utf8")) as IndexData);
const raw=new GLTFLoader().parseAsync(new Uint8Array(readFileSync(folder+"models/worm.glb")).buffer,"");
async function part(id:string){
 const p=db.byId.get(id)!,look=profile(p);
 const geometry=((await raw).scene.children.find(o=>o.userData.partId===id) as T.Mesh).geometry.clone();
 const material=new T.MeshPhysicalMaterial({color:look.pigment,roughness:look.roughness,vertexColors:true,clearcoat:.235});
 material.userData.tissue=look.tissue;
 visceralSurface(id,geometry,material);
 material.onBeforeCompile=s=>{
  s.uniforms.benchData={value:null};s.uniforms.benchSlope={value:null};
 };
 material.customProgramCacheKey=()=>"bench";
 visceralShader(id,false,material);
 return {id,p,label:p.name,geometry,material,primary:true};
}

test("only the two worm plates change; preserve authored topology, pigment and the visceral hooks",async()=>{
 let changed=0;
 for(const group of assemblies.filter(a=>a.id.startsWith("worm"))){
  for(const id of group.parts){
   const {geometry:g,p,material:m}=await part(id);
   const {position,normal,color:c}=g.attributes,index=g.index,bytes=c.array.slice();
   const pigment=m.color.clone(),previous=m.customProgramCacheKey();
   wormFinish(p,g,m);
   assert.ok(position===g.attributes.position&&normal===g.attributes.normal&&index===g.index,id);
   assert.ok(m.color.equals(pigment)&&!m.transparent&&m.depthWrite,id);
   assert.deepEqual(c.array,bytes,id);
   const a=g.attributes.color;
   if(group.id==="worm-body"){
    assert.ok(c===a&&m.customProgramCacheKey()===previous,id);
    continue;
   }
   assert.ok(a!==c&&a.count===c.count&&a.itemSize===4&&a.array instanceof Float32Array,id);
   assert.ok(a.array.every(q=>Number.isFinite(q)&&q>=0),id);
   for(let i=0;i<a.count;i++)assert.ok(Math.abs(a.getW(i)-c.getW(i))<1e-6,id);
   changed++;
   const cache=m.customProgramCacheKey();
   wormFinish(p,g,m);
   assert.ok(g.attributes.color===a&&cache===m.customProgramCacheKey(),id);
   const shader={uniforms:{},fragmentShader:T.ShaderLib.physical.fragmentShader,vertexShader:T.ShaderLib.physical.vertexShader};
   m.onBeforeCompile(shader as Parameters<typeof m.onBeforeCompile>[0],{} as T.WebGLRenderer);
   const code=shader.fragmentShader;
   if(m.userData.visceral)assert.ok(code.includes("visceralResponse"),id);
   if(!m.userData.visceral||id==="worm-gut-wall")assert.ok(code.includes("uniform float wormFrame;"),id);
   assert.equal(code.split("#include <clearcoat_normal_fragment_begin>").length,2);
   g.dispose();m.dispose();
  }
 }
 assert.equal(changed,26);
});

test("native sections retain their own cap colours and split the new skin at the same points",async()=>{
 for(const id of ["worm-coelom","worm-epidermis","worm-wall","worm-esophagus"]){
  const s=await part(id),plane=new T.Plane(new T.Vector3(1,.11,.07),.53).normalize();
  const cut=new T.MeshPhysicalMaterial({vertexColors:true});
  const old=nativeFaces(s,plane,cut);
  assert.ok(old?.positive.length&&old.negative.length,id);
  wormFinish(s.p,s.geometry,s.material);
  const next=nativeFaces(s,plane,cut);
  assert.ok(next?.positive.length&&next.negative.length,id);
  for(const side of ["positive","negative"] as const){
   for(const name of ["position","normal","color"]){
    assert.deepEqual(next[side][0].geometry.attributes[name].array,old[side][0].geometry.attributes[name].array,id);
   }
  }
  const sides=bisect([s],[],plane,next.positive,next.negative);
  assert.ok(sides,id);
  for(const items of [sides.positive,sides.negative]){
   const shell=items.find(q=>q.primary)!,cap=items.find(q=>q.face)!;
   assert.ok(shell.material===s.material&&cap.material===cut,id);
   assert.ok(shell.geometry.attributes.color.array.every(Number.isFinite),id);
   assert.equal(shell.geometry.attributes.color.itemSize,4);
   for(const item of items)item.geometry.dispose();
  }
  for(const item of [...next.positive,...next.negative,...old.positive,...old.negative])item.geometry.dispose();
  cut.dispose();s.geometry.dispose();s.material.dispose();
 }
});

test("each fresh detailed shell keeps the same finish when both halves share a material",async()=>{
 for(const id of ["worm-longitudinal","worm-gut-wall","worm-gizzard"]){
  const {p,geometry:g,material:m}=await part(id);
  const fresh=g.clone();
  wormFinish(p,g,m);
  const previous=m.onBeforeCompile,cache=m.customProgramCacheKey();
  wormFinish(p,fresh,m);
  assert.notEqual(fresh.attributes.color,g.attributes.color);
  assert.deepEqual(fresh.attributes.color.array,g.attributes.color.array,id);
  assert.equal(previous,m.onBeforeCompile);
  assert.equal(cache,m.customProgramCacheKey());
  fresh.dispose();g.dispose();m.dispose();
 }
});
