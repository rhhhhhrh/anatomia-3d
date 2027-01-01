import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {profile} from "../app/atlas/appearance";
import {Catalog,type IndexData} from "../app/atlas/catalog";
import {animalFinish,animalShader,plateTone} from "../app/atlas/porcine/animalFinish";
import {fishFinish} from "../app/atlas/porcine/fishFinish";

const folder=new URL("../public/assets/atlas/study/",import.meta.url);
const db=new Catalog(JSON.parse(readFileSync(new URL("index.json",folder),"utf8")) as IndexData);
const loaded=new Map<string,Promise<T.Group>>();
async function read(id:string){
 const part=db.byId.get(id)!,look=profile(part);
 if(!loaded.has(part.file)){
  const data=readFileSync(new URL("models/"+part.file+".glb",folder));
  loaded.set(part.file,new GLTFLoader().parseAsync(new Uint8Array(data).buffer,"").then(x=>x.scene));
 }
 const original=(await loaded.get(part.file)!).children.find(o=>o.userData.partId===id) as T.Mesh;
 const g=original.geometry.clone() as T.BufferGeometry;
 const m=new T.MeshPhysicalMaterial({color:look.pigment,vertexColors:true,side:T.DoubleSide,roughness:look.roughness});
 animalFinish(id,g,m);
 m.onBeforeCompile=s=>{
  s.uniforms.benchData={value:null};
  s.fragmentShader="varying vec4 vAnimal;\n"+s.fragmentShader;
 };
 fishFinish(part,g,m);
 return {g,m};
}

function correlation(x:number[],y:number[]){
 const mean=(a:number[])=>a.reduce((s,v)=>s+v,0)/a.length;
 const u=mean(x),v=mean(y);
 let xx=0,yy=0,xy=0;
 for(let i=0;i<x.length;i++){
  const a=x[i]-u,b=y[i]-v;
  xx+=a*a;yy+=b*b;xy+=a*b;
 }
 return xy/Math.sqrt(xx*yy);
}

test("the 408 cap tones on each flank are fixed per scale without the original row-wise ramp",async()=>{
 for(const id of ["fish-body","fish-wall"]){
  const {g,m}=await read(id),f=g.attributes.atlasWild,keys:number[]=[];
  for(let i=0;i<f.count;i++)if(f.getW(i)>=1){
   const tint=plateTone(f.getW(i));
   if(f.getX(i)===-1)keys.push(tint);
   assert.equal(tint,keys.at(-1));
   assert.ok(tint>=-.5&&tint<=.5);
  }
  assert.equal(keys.length,408);
  assert.ok(Math.abs(correlation(keys.slice(1),keys.slice(0,-1)))<.19);
  g.dispose();m.dispose();
 }
});

test("the fin mask reads the actual span and excludes the two unsplit border rays",async()=>{
 for(const id of ["fish-tail","fish-dorsal","fish-anal","fish-pectoral","fish-pelvic"]){
  const {g,m}=await read(id),f=g.attributes.atlasWild;
  const branches=new Set<number>();
  let panels=0,last=0;
  for(let i=0;i<f.count;i++){
   if(f.getW(i)===-2)branches.add(f.getX(i));
   if(f.getW(i)>0&&f.getZ(i)>0){
    if(f.getX(i)===0&&f.getY(i)===0)panels++;
    last=Math.max(last,f.getX(i));
   }
  }
  const {vertexShader,fragmentShader}=T.ShaderLib.physical;
  const s={vertexShader,fragmentShader,uniforms:{}} as Parameters<T.Material["onBeforeCompile"]>[0];
  m.onBeforeCompile(s,{} as T.WebGLRenderer);
  assert.equal(s.uniforms.fishIntervals.value,last,id);
  assert.equal(branches.size,panels*2*(last-1),id);
  assert.ok(branches.size>0&&!m.transparent&&m.depthWrite);
  assert.doesNotMatch(s.fragmentShader,/gl_FragDepth|discard;/);
  g.dispose();m.dispose();
 }
});

test("the same soft hue follows each real contour and flight feather from root to tip in software",async()=>{
 for(const id of ["bird-body","bird-wing","bird-tail"]){
  const {g,m}=await read(id),{atlasWild:f,color:c}=g.attributes;
  const roots:number[]=[],tips:number[]=[];
  for(let i=0;i<f.count;i++){
   const hue=Math.log((c.getX(i)+.007)/(c.getZ(i)+.007));
   if(f.getW(i)===1)roots.push(hue);
   if(f.getW(i)===2)tips.push(hue);
  }
  assert.equal(roots.length,tips.length);
  assert.ok(roots.length>=12&&correlation(roots,tips)>.29,id);
  assert.doesNotMatch(animalShader(id),/gl_FragCoord|gl_FragDepth|discard;/);
  g.dispose();m.dispose();
 }
});
