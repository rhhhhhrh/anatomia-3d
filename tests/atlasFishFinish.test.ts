import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {Catalog,type IndexData} from "../app/atlas/catalog";
import {profile} from "../app/atlas/appearance";
import {assemblies} from "../app/atlas/porcine/assemblyCatalog";
import {animalFinish} from "../app/atlas/porcine/animalFinish";
import {carpForm} from "../app/atlas/porcine/carpForm";
import {fishFinish} from "../app/atlas/porcine/fishFinish";
import {splitShellGeometry} from "../app/atlas/sectionGeometry";
import {subtractWindows} from "../app/atlas/porcine/volumeWindow";

const folder="public/assets/atlas/study/";
const db=new Catalog(JSON.parse(readFileSync(folder+"index.json","utf8")) as IndexData);
const raw=new GLTFLoader().parseAsync(new Uint8Array(readFileSync(folder+"models/fish.glb")).buffer,"");
const pieces=assemblies.find(a=>a.id==="fish")!.parts;
const affected=new Set("body wall lateral eye tail dorsal anal pectoral pelvic".split(" ").map(n=>"fish-"+n));

async function read(id:string){
 const p=db.byId.get(id)!,look=profile(p);
 const original=(await raw).scene.children.find(o=>o.userData.partId===id) as T.Mesh;
 const g=original.geometry.clone() as T.BufferGeometry;
 const m=new T.MeshPhysicalMaterial({color:look.pigment,vertexColors:true,side:T.DoubleSide,
  roughness:look.roughness,clearcoat:.235});
 m.userData.tissue=look.tissue;
 animalFinish(id,g,m);
 m.onBeforeCompile=s=>{
  s.uniforms.benchData={value:null};
  if(g.attributes.atlasWild)s.fragmentShader="varying vec4 vAnimal;\n"+s.fragmentShader;
 };
 m.customProgramCacheKey=()=>"bench";
 return {p,g,m};
}

test("the carp film touches only the intended nine exteriors and preserves geometry, frames and occlusion",async()=>{
 let plates=0,webs=0,rays=0,changed=0;
 for(const id of pieces){
  const {p,g,m}=await read(id);
  const {position,normal,color:a,atlasWild:f}=g.attributes,index=g.index;
  const saved=a.array.slice(),tint=m.color.clone(),cache=m.customProgramCacheKey();
  fishFinish(p,g,m);
  const c=g.attributes.color;
  assert.ok(position===g.attributes.position&&normal===g.attributes.normal&&index===g.index,id);
  assert.equal(g.attributes.atlasWild,f);
  assert.deepEqual(a.array,saved,id);
  assert.ok(m.color.equals(tint)&&m.depthWrite&&!m.transparent&&m.opacity===1,id);
  if(!affected.has(id)){
   assert.equal(c,a);
   assert.equal(m.customProgramCacheKey(),cache);
  }else{
   assert.notEqual(c,a);
   assert.ok(c.count===position.count&&c.itemSize===4&&c.array.every(v=>Number.isFinite(v)&&v>=0),id);
   changed++;
   for(let i=0;i<c.count;i++){
    assert.ok(Math.abs(c.getW(i)-a.getW(i))<1e-6,id);
    if(!f)continue;
    if(id==="fish-body"||id==="fish-wall"){
     if(f.getW(i)>=1){plates++;continue}
     assert.equal(c.getX(i),a.getX(i),"no paint on the concave lining or shell");
     assert.equal(c.getY(i),a.getY(i));assert.equal(c.getZ(i),a.getZ(i));
    }else if(f.getW(i)>0)webs++;
    else if(f.getW(i)<0)rays++;
   }
   const previous=m.onBeforeCompile,key=m.customProgramCacheKey();
   fishFinish(p,g,m);
   assert.ok(g.attributes.color===c&&previous===m.onBeforeCompile&&m.customProgramCacheKey()===key,id);
   const shader={uniforms:{},fragmentShader:T.ShaderLib.physical.fragmentShader,vertexShader:T.ShaderLib.physical.vertexShader};
   m.onBeforeCompile(shader as Parameters<typeof m.onBeforeCompile>[0],{} as T.WebGLRenderer);
   assert.equal(shader.fragmentShader.split("#include <clearcoat_normal_fragment_begin>").length,2);
   assert.equal(shader.vertexShader.includes("attribute float fishZone;"),id==="fish-eye");
   if(f)assert.ok(shader.fragmentShader.includes("dFdx(path)"),id);
   assert.ok(!shader.fragmentShader.includes("discard;"));
  }
  g.dispose();m.dispose();
 }
 assert.equal(changed,9);assert.ok(plates>27000&&webs>9000&&rays>9000);
});

test("both eyes keep the original orbit, iris and pupil lofts, tinted independently of camera pose",async()=>{
 const {p,g,m}=await read("fish-eye"),fresh=await read("fish-eye");
 fishFinish(p,g,m);fishFinish(fresh.p,fresh.g,fresh.m);
 const {position,color,fishZone}=g.attributes;
 for(const side of [-1,1]){
  const counts=[0,0,0],light=[0,0,0];
  for(let i=0;i<position.count;i++)if(Math.sign(position.getZ(i))===side){
   const j=fishZone.getX(i)+1;
   counts[j]++;light[j]+=color.getX(i)*m.color.r+color.getY(i)*m.color.g;
  }
  assert.deepEqual(counts,[653,1397,653]);
  assert.ok(light[2]/counts[2]<.014&&light[1]/counts[1]>2*light[0]/counts[0]);
 }
 assert.deepEqual(fresh.g.attributes.color.array,color.array);
 assert.deepEqual(fresh.g.attributes.fishZone.array,fishZone.array);
 g.dispose();m.dispose();fresh.g.dispose();fresh.m.dispose();
});

test("analytical shell splits keep scale coordinates, the sampling boundary and cap colours separate",async()=>{
 const base=await read("fish-wall"),coated=await read("fish-wall");
 const {p,g,m}=coated;
 m.userData.cutSurface=true;
 const c=g.attributes.color;
 fishFinish(p,g,m);
 assert.equal(g.attributes.color,c);
 delete m.userData.cutSurface;
 fishFinish(p,g,m);
 const x=new T.Plane(new T.Vector3(1,.13,.09),15.21).normalize();
 const y=new T.Plane(new T.Vector3(0,1,0),2.32);
 const region=[new T.Plane(new T.Vector3(1,0,0),-8.3),new T.Plane(new T.Vector3(-1,0,0),28.7),
  new T.Plane(new T.Vector3(0,1,0),-9.2),new T.Plane(new T.Vector3(0,-1,0),22.6)];
 const clips=({g,m}:typeof base)=>{
  const left=splitShellGeometry(g,x)!,upper=splitShellGeometry(left.positive,y)!;
  const after=subtractWindows([{geometry:upper.positive,material:m,label:"fish-wall"}],[region]);
  assert.equal(after.length,1);
  assert.notEqual(after[0].geometry.index!.count,upper.positive.index!.count);
  return [left.positive,left.negative,upper.positive,upper.negative,after[0].geometry];
 };
 const a=clips(base),b=clips(coated);
 for(let i=0;i<a.length;i++){
  assert.deepEqual(a[i].index?.array,b[i].index?.array);
  for(const key of ["position","normal","atlasWild"])assert.deepEqual(a[i].attributes[key].array,b[i].attributes[key].array);
  assert.ok(b[i].attributes.color.count===a[i].attributes.position.count);
  a[i].dispose();b[i].dispose();
 }
 base.g.dispose();base.m.dispose();g.dispose();m.dispose();
});

test("carp relief follows the original plates and web without inverting faces or replacing the atlas source",async t=>{
 const mounted=await Promise.all([...affected].map(async id=>{
  const {p,g,m}=await read(id);fishFinish(p,g,m);
  t.after(()=>{g.dispose();m.dispose()});
  return {id,geometry:g,material:m,primary:true,label:id};
 }));
 const raw=mounted.map(s=>s.geometry.attributes.position);
 const copies=raw.map(a=>a.array.slice());
 carpForm(mounted);
 for(const [slot,{id,geometry:g}] of mounted.entries()){
  const old=raw[slot],p=g.attributes.position,index=g.index!;
  assert.notEqual(p,old,id);
  assert.deepEqual(old.array,copies[slot],id);
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
  let moved=0;
  for(let j=0;j<p.count;j++){
   const distance=a.fromBufferAttribute(p,j).distanceTo(b.fromBufferAttribute(old,j));
   if(distance>1e-5)moved++;
   if(id==="fish-wall"||id==="fish-body"){
    const frame=g.attributes.atlasWild;
    if(frame.getW(j)<=0)assert.equal(distance,0);
   }
   if(id==="fish-lateral")assert.ok(p.getZ(j)<old.getZ(j));
  }
  assert.ok(moved>24,id);
  if(id==="fish-body"||id==="fish-wall")assert.equal(moved,408*34);
  const face=(src:typeof p,start:number,out:T.Vector3)=>{
   a.fromBufferAttribute(src,index.getX(start));
   b.fromBufferAttribute(src,index.getX(start+1));
   c.fromBufferAttribute(src,index.getX(start+2));
   return out.crossVectors(b.sub(a),c.sub(a));
  };
  const now=new T.Vector3(),was=new T.Vector3();
  for(let j=0;j<index.count;j+=3){
   face(p,j,now);face(old,j,was);
   assert.ok(now.dot(was)>0&&now.lengthSq()>.0144*was.lengthSq(),id);
  }
 }
});
