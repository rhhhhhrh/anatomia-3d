import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {Catalog,assetRoot,isolate,speciesOptions} from "../app/atlas/catalog";
import {fromStudy,linkForView,landing} from "../app/atlas/navigation";
import {lessons,matchingLessons} from "../app/atlas/learning";
import {pairs,comparisonById} from "../app/atlas/comparisons";

const db=new Catalog(JSON.parse(readFileSync("public"+assetRoot+"/index.json","utf8")));
const old=()=>new URL("http://127.0.0.1:3058/?compare=respiration&animals=1&part=heart&topic=chambers&view=heart&solo=1");
test("from a paired view a refresh keeps the visible group, selected structure and faded neighbours",()=>{
 for(const pair of pairs)for(const side of pair.examples)for(const id of side.picks??db.preset(side.section).ids){
   const view=fromStudy(db,pair.id,side,id,0);
   const link=linkForView(old(),db,view);
   assert.equal(link.searchParams.get("topic"),pair.id);
   assert.equal(link.searchParams.get("view"),side.section);
   assert.equal(link.searchParams.get("part"),id);
   assert.equal(link.searchParams.has("compare")||link.searchParams.has("animals")||link.searchParams.has("solo"),false);
   const restored=landing(db,link.searchParams);
   assert.deepEqual(restored,view);
 }
});
test("restored single-part URLs can't retain the previous species or reopen the drawer",()=>{
 for(const initial of ["worm-cross","bird-flight","rat-fore","frog-surface","hand-left","locust-head"]){
   const view=isolate(db.preset(initial),db);
   const link=linkForView(new URL("http://127.0.0.1:3058/?animals=1&view=fish-motion&topic=jump"),db,view);
   const restored=landing(db,link.searchParams);
   assert.equal(restored.species,view.species);
   assert.deepEqual(restored.ids,view.ids);
   assert.equal(restored.selected,view.selected);
   assert.equal(link.searchParams.has("topic"),false);
 }
 const home=linkForView(old(),db,db.preset("overview"));
 assert.equal(home.search,"");
 assert.equal(landing(db,new URLSearchParams("topic=flight&view=heart&part=nothing")).selected,"heart");
});
test("course order respects the chosen animal and skips completed entries only when requested",()=>{
 const all={group:"all",unread:false};
 assert.deepEqual(matchingLessons(all,[]),lessons);
 for(const species of speciesOptions){
   const filter={group:species.id,unread:false};
   const group=matchingLessons(filter,[]);
   assert.ok(group.length>1);
   assert.deepEqual(matchingLessons(filter,[],group.at(-1)),[]);
   assert.ok(group.every(l=>db.preset(l.section).species===species.id));
   assert.equal(matchingLessons(filter,[group[1].id],group[0])[0],group[1]);
   assert.deepEqual(matchingLessons({...filter,unread:true},[group[0].id,group[1].id],group[0]),group.slice(2));
 }
});
test("the four chamber labels point to their own visible mesh from frontal and oblique directions",async()=>{
 const example=comparisonById("chambers")!.examples.find(e=>e.section==="heart")!;
 const raw=readFileSync("public"+assetRoot+"/models/heart.glb");
 const {scene}=await new GLTFLoader().parseAsync(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length),"");
 const meshes=example.picks!.map(id=>scene.getObjectByName(id) as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>);
 const ray=new T.Raycaster();
 assert.equal(meshes.length,4);
 for(const mesh of meshes)mesh.material.side=T.DoubleSide;
 scene.updateMatrixWorld(true);
 for(const dir of [[0,0,1],[.12,.08,1],[.3,.12,1]]){
   const v=new T.Vector3(...dir).normalize();
   const x=new T.Vector3(0,1,0).cross(v).normalize(),y=v.clone().cross(x);
   for(const mesh of meshes){
     const p=new T.Vector3(...db.byId.get(mesh.name)!.point);
     // A neighbourhood, not a single ray through a vertex/triangle edge.
     for(const u of [-.29,.29])for(const w of [-.29,.29]){
       const at=p.clone().addScaledVector(x,u).addScaledVector(y,w);
       ray.set(at.addScaledVector(v,500),v.clone().negate());
       const hit=ray.intersectObjects(meshes,false)[0]?.object;
       assert.equal(hit?.name,mesh.name,mesh.name+" from "+dir);
     }
   }
 }
 for(const mesh of meshes){mesh.geometry.dispose();mesh.material.dispose()}
});
