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
import {wormBodyFinish} from "../app/atlas/porcine/wormBodyFinish";

const folder="public/assets/atlas/study/";
const db=new Catalog(JSON.parse(readFileSync(folder+"index.json","utf8")) as IndexData);
const raw=new GLTFLoader().parseAsync(new Uint8Array(readFileSync(folder+"models/worm.glb")).buffer,"");
async function part(id:string){
 const p=db.byId.get(id)!,look=profile(p);
 const mesh=(await raw).scene.children.find(o=>o.userData.partId===id) as T.Mesh;
 const geometry=mesh.geometry.clone() as T.BufferGeometry;
 const material=new T.MeshPhysicalMaterial({color:look.pigment,roughness:look.roughness,vertexColors:true,clearcoat:.235});
 material.userData.tissue=look.tissue;
 material.onBeforeCompile=s=>{
  s.uniforms.benchData={value:null};s.uniforms.benchSlope={value:null};
  s.uniforms.benchScale={value:scale};
 };
 material.customProgramCacheKey=()=>"bench";
 return {id,p,label:p.name,geometry,material,primary:true};
}
const scale=new T.Vector4(77,1,0,0);

test("limit the body finish to nine original pieces and preserve all 1,048 bristles",async()=>{
 let changed=0,unchanged=0;
 for(const group of assemblies.filter(a=>a.id.startsWith("worm")))for(const id of group.parts){
  const {geometry:g,p,material:m}=await part(id);
  const {position,normal,color:c}=g.attributes,index=g.index,bytes=c.array.slice();
  const tint=m.color.clone(),previous=m.customProgramCacheKey();
  wormBodyFinish(p,g,m);
  assert.ok(position===g.attributes.position&&normal===g.attributes.normal&&index===g.index,id);
  assert.ok(m.color.equals(tint)&&!m.transparent&&m.depthWrite,id);
  assert.deepEqual(c.array,bytes,id);
  const a=g.attributes.color,cache=m.customProgramCacheKey();
  if(group.id!=="worm-body"){
   assert.ok(c===a&&cache===previous&&!g.attributes.wormFlow,id);
   unchanged++;
  }else{
   assert.ok(a!==c&&a.count===c.count&&a.itemSize===4&&a.array instanceof Float32Array,id);
   assert.ok(a.array.every(q=>Number.isFinite(q)&&q>=0),id);
   for(let i=0;i<a.count;i++)assert.ok(Math.abs(a.getW(i)-c.getW(i))<1e-6,id);
   changed++;
   if(id==="worm-bristles"){
    assert.equal(position.count,1048*17);
    assert.equal(index?.count,1048*30*3);
   }
   wormBodyFinish(p,g,m);
   assert.ok(g.attributes.color===a&&cache===m.customProgramCacheKey(),id);
   const shader={uniforms:{} as Record<string,T.IUniform>,...{fragmentShader:T.ShaderLib.physical.fragmentShader,
    vertexShader:T.ShaderLib.physical.vertexShader}};
   m.onBeforeCompile(shader as Parameters<typeof m.onBeforeCompile>[0],{} as T.WebGLRenderer);
   const skinned=["first","anterior","trunk","tail","clitellum"].includes(id.slice(5));
   assert.equal(shader.uniforms.benchScale.value,scale);
   assert.equal(shader.vertexShader.includes("attribute vec4 wormFlow"),skinned);
   assert.equal(shader.fragmentShader.includes("material.clearcoat*="),skinned);
   assert.equal(shader.fragmentShader.split("#include <clearcoat_normal_fragment_begin>").length,2);
   assert.equal(shader.fragmentShader.split("#include <lights_physical_fragment>").length,2);
   if(skinned)assert.equal(shader.uniforms.wormSaddle.value,Number(id==="worm-clitellum"));
  }
  g.dispose();m.dispose();
 }
 assert.equal(changed,9);assert.equal(unchanged,26);
});

test("continuous body stations follow the bends of all 132 real segments, omitting caps and terminal oval",async()=>{
 let segments=0;
 for(const [name,start,end] of [["first",0,1],["anterior",1,31],["trunk",31,105],["tail",105,132]] as const){
  const {geometry:g,p,material:m}=await part("worm-"+name);
  wormBodyFinish(p,g,m);
  const {wormFlow:f,wormAxis:v,color:c,position:r}=g.attributes;
  assert.equal(f.getW(34),0);
  assert.equal(f.getW(35+((end-start)*10+1)*34),0);
  assert.equal(f.getW(r.count-1),0);
  const brightness=(j:number)=>c.getX(j)*m.color.r+2*c.getY(j)*m.color.g;
  for(let q=start;q<end;q++){
   const j=35+((q-start)*10+5)*34;
   assert.ok(Math.abs(f.getZ(j)*132-q-.5)<.003);
   assert.equal(f.getW(j),1);assert.equal(f.getX(j),1);assert.equal(f.getX(j+17),-1);
   assert.ok(brightness(j)<brightness(j+17),name);
   const axis=new T.Vector3().fromBufferAttribute(v,j);
   const measured=new T.Vector3().fromBufferAttribute(r,j+170).sub(new T.Vector3().fromBufferAttribute(r,j-170));
   assert.ok(Math.abs(axis.length()-1)<.012&&axis.normalize().dot(measured.normalize())>.9999);
   segments++;
  }
  g.dispose();m.dispose();
 }
 assert.equal(segments,132);
 const {geometry:g,p,material:m}=await part("worm-clitellum");
 wormBodyFinish(p,g,m);
 const f=g.attributes.wormFlow;
 assert.ok(Math.abs(f.getZ(28)*132-31)<.003&&Math.abs(f.getZ(73*57-1)*132-37)<.003);
 assert.equal(f.getW(73*57-1),1);assert.equal(f.getW(73*57),0);
 g.dispose();m.dispose();
});

test("oblique section caps stay byte-identical and both shell halves interpolate the skin fields",async()=>{
 for(const id of ["worm-first","worm-clitellum"]){
  const s=await part(id),g=s.geometry;
  g.computeBoundingBox();
  const plane=new T.Plane().setFromNormalAndCoplanarPoint(new T.Vector3(1,.21,.08).normalize(),
   g.boundingBox!.getCenter(new T.Vector3()));
  const cut=new T.MeshPhysicalMaterial({vertexColors:true});
  const old=nativeFaces(s,plane,cut);
  assert.ok(old?.positive.length&&old.negative.length,id);
  wormBodyFinish(s.p,g,s.material);
  const next=nativeFaces(s,plane,cut);
  assert.ok(next?.positive.length&&next.negative.length,id);
  for(const side of ["positive","negative"] as const)for(const name of ["position","normal","color"]){
   assert.deepEqual(next[side][0].geometry.attributes[name].array,old[side][0].geometry.attributes[name].array,id);
  }
  const sides=bisect([s],[],plane,next.positive,next.negative);
  assert.ok(sides,id);
  for(const items of [sides.positive,sides.negative]){
   const shell=items.find(q=>q.primary)!,cap=items.find(q=>q.face)!;
   assert.ok(shell.material===s.material&&cap.material===cut&&!cap.geometry.attributes.wormFlow,id);
   for(const key of ["wormFlow","wormAxis"]){
    const attr=shell.geometry.attributes[key];
    assert.equal(attr.count,shell.geometry.attributes.position.count);
    assert.ok(attr.normalized&&attr.array.constructor===g.attributes[key].array.constructor);
   }
   for(const item of items)item.geometry.dispose();
  }
  for(const item of [...next.positive,...next.negative,...old.positive,...old.negative])item.geometry.dispose();
  cut.dispose();g.dispose();s.material.dispose();
 }
});
