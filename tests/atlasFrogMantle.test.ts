import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import type {IndexData} from "../app/atlas/catalog";
import {profile} from "../app/atlas/appearance";
import {animalFinish,animalLining} from "../app/atlas/porcine/animalFinish";

import {BenchLens} from "../app/atlas/porcine/BenchLens";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import type {Catalog} from "../app/atlas/catalog";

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


test("only the outside frog overlap carries the shallow receiver mask in the film pass",async()=>{
 const deck=new SpecimenDeck("frog",{...db,byId:catalog} as unknown as Catalog);
 const lens=new BenchLens();
 const finish=deck["finish"]!;
 async function shade(id:string,cut=false){
  const {g,m}=await read(id);
  animalFinish(id,g,m);
  animalLining(id,g);
  const p=g.attributes.position.array.slice(),n=g.attributes.normal.array.slice();
  const frame=g.attributes.atlasWild.array.slice(),colors=g.attributes.color.array.slice();
  const skin=finish.convert(m,cut,id);
  const shader={...T.ShaderLib.physical,uniforms:{}} as unknown as Parameters<typeof skin.onBeforeCompile>[0];
  skin.onBeforeCompile(shader,{} as T.WebGLRenderer);
  assert.equal(skin.transparent,false);
  assert.equal(skin.opacity,1);
  assert.equal(skin.depthWrite,true);
  assert.ok(!shader.fragmentShader.includes("gl_FragDepth"));
  assert.deepEqual(p,g.attributes.position.array);
  assert.deepEqual(n,g.attributes.normal.array);
  assert.deepEqual(frame,g.attributes.atlasWild.array);
  assert.deepEqual(colors,g.attributes.color.array);
  g.dispose();m.dispose();
  return shader;
 }
 try{
  const trunk=await shade("frog-skin"),wall=await shade("frog-wall");
  assert.ok(wall.uniforms.benchOrigin.value.equals(trunk.uniforms.benchOrigin.value));
  assert.equal(wall.uniforms.benchScale.value.x,trunk.uniforms.benchScale.value.x);
  for(const shader of [trunk,wall]){
   assert.match(shader.fragmentShader,/#ifndef TONE_MAPPING\s+const vec4 roll=/);
   assert.equal(shader.fragmentShader.split("gl_FragColor.a+=").length,2);
  }
  for(const shader of [await shade("frog-wall",true),await shade("frog-hindlimbs"),await shade("fish-wall")]){
   assert.ok(!shader.fragmentShader.includes("gl_FragColor.a+="));
  }
  const film=lens["pass"].material.fragmentShader;
  assert.match(film,/lit\.a-1\./);
  assert.match(film,/if\(joint<=\.001\)return 0\.;/);
  assert.match(film,/if\(jump>=\.022\)return 0\.;/);
 }finally{lens.dispose();deck.dispose()}
});
