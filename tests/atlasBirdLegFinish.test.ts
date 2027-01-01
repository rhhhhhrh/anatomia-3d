import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {profile} from "../app/atlas/appearance";
import {Catalog,type IndexData} from "../app/atlas/catalog";
import {animalFinish,animalShader} from "../app/atlas/porcine/animalFinish";
import {birdOverlap} from "../app/atlas/porcine/birdLegFinish";
import {splitShellGeometry} from "../app/atlas/sectionGeometry";

const url=new URL("../public/assets/atlas/study/",import.meta.url);
const db=new Catalog(JSON.parse(readFileSync(new URL("index.json",url),"utf8")) as IndexData);
const data=readFileSync(new URL("models/bird.glb",url));
const bird=new GLTFLoader().parseAsync(new Uint8Array(data).buffer,"");
async function read(id:string){
 const obj=(await bird).scene.children.find(o=>o.userData.partId===id) as T.Mesh;
 const geometry=obj.geometry.clone() as T.BufferGeometry;
 const material=new T.MeshStandardMaterial({side:T.DoubleSide,color:profile(db.byId.get(id)!).pigment,vertexColors:true});
 animalFinish(id,geometry,material);
 return {id,geometry,material,source:obj.geometry as T.BufferGeometry};
}

test("leg down and toe scales stay on the source lofts through a cut without changing the pick surface",async()=>{
 for(const id of ["bird-leg","bird-shank","bird-toes"]){
  const {geometry:g,material:m,source}=await read(id);
  const {atlasWild:f,color:c,position:p}=g.attributes;
  assert.equal(f.count,p.count);assert.ok(f.array.every(Number.isFinite));
  assert.ok(m.roughness>.5&&m.userData.animalCoat<.07&&m.depthWrite&&!m.transparent);
  assert.deepEqual(g.index!.array,source.index!.array);
  for(const key of ["position","normal"])assert.deepEqual(g.attributes[key].array,source.attributes[key].array);
  let low=Infinity,high=-Infinity;
  for(let i=0;i<p.count;i++){
   assert.equal(c.getW(i),source.attributes.color.getW(i));
   const ratio=c.getX(i)/Math.max(.001,c.getZ(i));
   low=Math.min(low,ratio);high=Math.max(high,ratio);
   if(id==="bird-toes")assert.equal(f.getW(i),8);
   if(id==="bird-shank")assert.ok(f.getW(i)===13||f.getW(i)===0);
  }
  assert.ok(high-low>.06,id);
  animalFinish(id,g,m);assert.equal(g.attributes.color,c);assert.equal(g.attributes.atlasWild,f);
  const level=id==="bird-leg"?-39:id==="bird-shank"?-63:-79.7;
  const split=splitShellGeometry(g,new T.Plane(new T.Vector3(0,1,0),-level));
  assert.ok(split);
  for(const part of [split.positive,split.negative]){
   assert.equal(part.attributes.atlasWild.count,part.attributes.position.count);
   assert.ok(part.attributes.atlasWild.array.every(Number.isFinite));
   part.dispose();
  }
  g.dispose();m.dispose();
 }
 assert.equal(animalShader("bird-claws"),"");
 assert.equal(animalShader("bird-frame"),"");
});

test("inner pigeon depth bias is active only while the two original surfaces are registered and visible",async()=>{
 const outer=await read("bird-body"),inner=await read("bird-frame");
 birdOverlap([outer,inner]);
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(),m=inner.material;
 const a=new T.Mesh(outer.geometry,outer.material),b=new T.Mesh(inner.geometry,m);
 scene.add(a,b);
 const show=()=>{
  scene.updateMatrixWorld(true);
  m.onBeforeRender({} as T.WebGLRenderer,scene,camera,b.geometry,b,new T.Group());
  return m.polygonOffset;
 };
 const ray=new T.Raycaster(new T.Vector3(-65,92,100),new T.Vector3(0,0,-1));
 const depth=()=>ray.intersectObjects([a,b]).map(x=>x.distance);
 const original=depth();assert.ok(original.length>=2);
 assert.ok(show()&&m.polygonOffsetUnits>0);
 assert.deepEqual(depth(),original);
 a.visible=false;assert.equal(show(),false);a.visible=true;
 a.position.x=1;assert.equal(show(),false);a.position.x=0;
 const copy=b.geometry.clone();b.geometry=copy;assert.equal(show(),false);
 b.geometry=inner.geometry;assert.ok(show());
 a.removeFromParent();assert.equal(show(),false);
 copy.dispose();
 for(const s of [inner,outer]){s.geometry.dispose();s.material.dispose()}
});
