import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {profile} from "../app/atlas/appearance";
import {Catalog,type IndexData} from "../app/atlas/catalog";
import {assemblies} from "../app/atlas/porcine/assemblyCatalog";
import {ratFinish} from "../app/atlas/porcine/ratFinish";

const folder="public/assets/atlas/study/";
const db=new Catalog(JSON.parse(readFileSync(folder+"index.json","utf8")) as IndexData);
const group=assemblies.find(g=>g.id==="rat")!;
const raw=new GLTFLoader().parseAsync(new Uint8Array(readFileSync(folder+"models/rat-study.glb")).buffer,"");

async function surfaces(){
 const scan=(await raw).scene;
 return group.parts.map(id=>{
  const source=(scan.children.find(o=>o.userData.partId===id) as T.Mesh).geometry;
  const look=profile(db.byId.get(id)!);
  const m=new T.MeshPhysicalMaterial({color:look.pigment,roughness:look.roughness,vertexColors:true});
  m.userData.tissue=look.tissue;
  m.onBeforeCompile=s=>{
   s.uniforms.benchData={value:null};s.uniforms.benchSlope={value:null};
   s.uniforms.benchOrigin={value:new T.Vector3(...db.byId.get(id)!.center)};
   s.uniforms.benchScale={value:new T.Vector4(...db.byId.get(id)!.size,1)};
  };
  m.customProgramCacheKey=()=>"bench";
  return {id,label:id,primary:true,material:m,geometry:source.clone(),source};
 });
}

test("all shared rat scan vertices retain one colour and curvature without welding, moving or reindexing",async()=>{
 const all=await surfaces();
 ratFinish(group,all);
 const samples=new Map<string,number[]>();
 let shared=0,triangles=0,delta=0;
 for(const {id,geometry:g,source,material:m} of all){
  const {position:p,color:c,ratRelief:t}=g.attributes;
  assert.deepEqual(g.index!.array,source.index!.array,id);
  assert.deepEqual(p.array,source.attributes.position.array,id);
  assert.deepEqual(g.attributes.normal.array,source.attributes.normal.array,id);
  assert.ok(source.attributes.color.array instanceof Uint8Array&&!source.attributes.ratRelief,id);
  assert.ok(c.array instanceof Float32Array&&c.count===p.count&&t.count===p.count,id);
  assert.ok(m.color.equals(new T.Color(profile(db.byId.get(id)!).pigment)),id);
  triangles+=g.index!.count/3;
  for(let i=0;i<p.count;i++){
   const key=p.getX(i)+","+p.getY(i)+","+p.getZ(i);
   const color=[c.getX(i)*m.color.r,c.getY(i)*m.color.g,c.getZ(i)*m.color.b,t.getX(i),t.getY(i)];
   assert.ok(Math.abs(c.getW(i)-source.attributes.color.getW(i))<1e-6);
   assert.ok(color.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
   const other=samples.get(key);
   if(!other){samples.set(key,color);continue}
   shared++;
   for(let k=0;k<color.length;k++)delta=Math.max(delta,Math.abs(other[k]-color[k]));
  }
 }
 assert.equal(triangles,100000);assert.equal(shared,1541);
 assert.ok(delta<1e-6,String(delta));
});

test("only an intact rat assembly receives the finish once, with a common rest-space field",async()=>{
 const all=await surfaces();
 ratFinish(assemblies.find(a=>a.id==="frog")!,all);
 ratFinish(group,all.slice(1));
 ratFinish(group,all.map((s,i)=>({...s,face:i===1})));
 assert.ok(all.every(s=>!s.geometry.hasAttribute("ratRelief")));
 ratFinish(group,all);
 const before=all.map(s=>s.geometry.attributes.color);
 ratFinish(group,all);
 for(const [i,s] of all.entries()){
  assert.equal(s.geometry.attributes.color,before[i]);
  const shader={uniforms:{} as Record<string,{value:T.Vector3|T.Vector4}>,
   vertexShader:T.ShaderLib.physical.vertexShader,fragmentShader:T.ShaderLib.physical.fragmentShader};
  s.material.onBeforeCompile(shader as Parameters<typeof s.material.onBeforeCompile>[0],{} as T.WebGLRenderer);
  assert.deepEqual(shader.uniforms.benchOrigin.value.toArray(),[0,0,0]);
  assert.deepEqual(shader.uniforms.benchScale.value.toArray(),[48,.64,0,1]);
  assert.equal(shader.vertexShader.split("attribute vec2 ratRelief;").length,2);
  assert.equal(shader.fragmentShader.split("float hollow=vRatRelief.x;").length,2);
  assert.ok(shader.fragmentShader.includes("labCoord"));
  s.material.dispose();s.geometry.dispose();
 }
});
