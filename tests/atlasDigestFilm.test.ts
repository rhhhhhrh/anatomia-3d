import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import type {IndexData} from "../app/atlas/catalog";
import {splitShellGeometry} from "../app/atlas/sectionGeometry";
import {visceralSurface,visceralShader} from "../app/atlas/porcine/visceralFinish";

const root=new URL("../public/assets/atlas/study/",import.meta.url);
const db=JSON.parse(readFileSync(new URL("index.json",root),"utf8")) as IndexData;
const file=db.parts.find(p=>p.id==="frog-intestine")!.file;
const bytes=readFileSync(new URL("models/"+file+".glb",root));
const frog=new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer,"");
async function fresh(id="frog-intestine"){
 const mesh=(await frog).scene.children.find(m=>m.userData.partId===id);
 assert.ok(mesh instanceof T.Mesh,id);
 return mesh.geometry.clone() as T.BufferGeometry;
}
function coat(id:string,g:T.BufferGeometry,reference?:T.BufferGeometry){
 const m=new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true});
 visceralSurface(id,g,m,reference);
 return m;
}
function program(id:string,source:T.Material,cut=false){
 const m=new T.MeshPhysicalMaterial();
 m.userData={...source.userData};
 m.customProgramCacheKey=()=>"test-bench";
 visceralShader(id,cut,m);
 const shader={...T.ShaderLib.physical,uniforms:{}};
 m.onBeforeCompile(shader as unknown as Parameters<typeof m.onBeforeCompile>[0],{} as T.WebGLRenderer);
 return {...shader,key:m.customProgramCacheKey()};
}

test("the five native frog sweeps keep positions, pick normals, RGBA alpha and cyclic grain",async()=>{
 for(const [id,sides] of [["frog-esophagus",16],["frog-stomach",28],["frog-duodenum",18],
                          ["frog-intestine",18],["frog-rectum",16]] as const){
  const g=await fresh(id),plain=g.clone(),before=g.clone(),raw=g.attributes.color;
  coat(id,plain,plain);
  const m=coat(id,g),{digestArc:arc,color}=g.attributes;
  assert.equal(m.userData.digestFilm,id);
  assert.equal(arc.itemSize,4);
  assert.equal(arc.count,g.attributes.position.count);
  assert.ok(arc.array.every(Number.isFinite));
  assert.deepEqual(g.index!.array,before.index!.array);
  for(const key of ["position","normal"])assert.deepEqual(g.attributes[key].array,before.attributes[key].array);
  assert.deepEqual(raw.array,before.attributes.color.array);
  assert.equal(arc.getW(0),0);
  assert.equal(arc.getW(arc.count-1),0);
  let changes=0;
  for(let i=0;i<arc.count;i++){
   assert.equal(color.getW(i),raw.getW(i));
   if(color.getY(i)!==plain.attributes.color.getY(i))changes++;
  }
  assert.ok(changes>arc.count*.4,id);
  const chord=(i:number,j:number)=>Math.hypot(arc.getY(i)-arc.getY(j),arc.getZ(i)-arc.getZ(j));
  for(let start=1;start<arc.count-1;start+=sides){
   if(start>1)assert.ok(arc.getX(start)>arc.getX(start-1));
   const edge=chord(start,start+1);
   assert.ok(edge>0);
   assert.ok(Math.abs(edge-chord(start,start+sides-1))<1e-5);
   for(let j=0;j<sides;j++)assert.equal(arc.getX(start+j),arc.getX(start));
  }
  visceralSurface(id,g,m);
  assert.equal(g.attributes.color,color);
  assert.equal(g.attributes.digestArc,arc);
  const again=await fresh(id);
  coat(id,again);
  assert.deepEqual(again.attributes.color.array,color.array);
  assert.deepEqual(again.attributes.digestArc.array,arc.array);
 }
});

test("splitting a coated sweep leaves both shells in the same rest-space grain frame",async()=>{
 const g=await fresh(),raw=g.clone();
 coat("frog-intestine",g);
 const plane=new T.Plane(new T.Vector3(1,0,0),6.125);
 const pieces=splitShellGeometry(g,plane),ordinary=splitShellGeometry(raw,plane);
 assert.ok(pieces&&ordinary);
 const samples=new Map<string,number[]>();
 for(const side of ["positive","negative"] as const){
  const part:T.BufferGeometry|undefined=pieces[side],plain:T.BufferGeometry|undefined=ordinary[side];
  assert.ok(part&&plain);
  assert.deepEqual(part.index!.array,plain.index!.array);
  for(const key of ["position","normal"])assert.deepEqual(part.attributes[key].array,plain.attributes[key].array);
  const p:T.BufferAttribute|T.InterleavedBufferAttribute=part.attributes.position;
  const arc:T.BufferAttribute|T.InterleavedBufferAttribute=part.attributes.digestArc;
  assert.equal(arc.count,p.count);
  assert.ok(arc.array.every(Number.isFinite));
  let edgeCount=0;
  for(let i=0;i<arc.count;i++){
   if(Math.abs(p.getX(i)+6.125)>1e-6)continue;
   const key=[p.getY(i),p.getZ(i)].join(",");
   const grain=[arc.getX(i),arc.getY(i),arc.getZ(i),arc.getW(i)];
   if(side==="positive")samples.set(key,grain);
   else assert.deepEqual(grain,samples.get(key));
   edgeCount++;
  }
  assert.ok(edgeCount>20);
 }
});

test("only a recognised intact sweep gets local directional PCF and no extra volume lookup",async()=>{
 const id="frog-intestine",stock=T.ShaderChunk.lights_fragment_begin;
 const coated=coat(id,await fresh()),actual=program(id,coated);
 const plain=await fresh(),ordinary=program(id,coat(id,plain,plain));
 assert.notEqual(actual.key,ordinary.key);
 assert.match(actual.vertexShader,/attribute vec4 digestArc;/);
 assert.match(actual.fragmentShader,/digestShadow\(\s*directionalShadowMap/);
 assert.match(actual.fragmentShader,/getShadow\(\s*spotShadowMap/);
 assert.match(actual.fragmentShader,/getPointShadow\(\s*pointShadowMap/);
 assert.match(actual.fragmentShader,/directLight.visible && receiveShadow/);
 assert.match(actual.fragmentShader,/defined\( SHADOWMAP_TYPE_PCF \)/);
 assert.match(actual.fragmentShader,/return getShadow\(depths,size,strength,bias,radius,coord\)/);
 assert.match(actual.fragmentShader,/p.z\+=bias;/);
 assert.match(actual.fragmentShader,/return mix\(1\.,lit,strength\);/);
 assert.match(actual.fragmentShader,/texture2DCompare\(depths,row\+float\(i\)\*stepX,p.z\)/);
 assert.match(actual.fragmentShader,/for\(int j=0;j<4;j\+\+\)[\s\S]*for\(int i=0;i<4;i\+\+\)/);
 assert.match(actual.fragmentShader,/texture\(benchData,grainAt\)/);
 const reads=(s:string)=>s.match(/texture\(bench(?:Data|Slope),/g)?.length;
 assert.equal(reads(actual.fragmentShader),reads(ordinary.fragmentShader));
 assert.deepEqual(Object.keys(actual.uniforms),Object.keys(ordinary.uniforms));
 assert.equal(stock,T.ShaderChunk.lights_fragment_begin);
 const cut=program(id,coated,true);
 assert.match(cut.vertexShader,/attribute float visceralDepth/);
 for(const fallback of [cut,ordinary])assert.doesNotMatch(fallback.fragmentShader,/digestShadow|vDigestArc/);
 for(const other of ["frog-skin","frog-wall","frog-liver","frog-cloaca","bird-intestine","fish-intestine","worm-intestine"]){
  const g=await fresh(),m=coat(other,g);
  assert.ok(!g.hasAttribute("digestArc"));
  assert.doesNotMatch(program(other,m).fragmentShader,/digestShadow|vDigestArc/);
 }
 for(const offset of [0,8134,19331]){
  const g=await fresh(),index=g.index!;
  index.setX(offset,index.getX(offset)+1);
  const m=coat(id,g);
  assert.ok(!g.hasAttribute("digestArc"));
  assert.equal(program(id,m).key,ordinary.key);
 }
});
