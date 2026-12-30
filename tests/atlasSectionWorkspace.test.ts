import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import type {Catalog,IndexData,Part} from "../app/atlas/catalog";
import type {Studio} from "../app/atlas/studio";
import {initialCut,specimens} from "../app/atlas/dissection";
import {localSpecimen} from "../app/atlas/localSpecimen";
import {newFrame,sectionPlane} from "../app/atlas/sectionPose";
import {splitShellGeometry} from "../app/atlas/sectionGeometry";
import {SectionModel} from "../app/atlas/SectionModel";
import {SectionNotes,anchorOnShell,dragPlane,projectNotes} from "../app/atlas/sectionWorkspace";
import {surfaceHit} from "../app/atlas/spatialHit";

const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const specimen=(g:T.BufferGeometry)=>new T.Mesh(g,new T.MeshBasicMaterial({side:T.DoubleSide}));
const lens=(perspective:boolean)=>{
 const camera=perspective?new T.PerspectiveCamera(52,1.5,.1,70):new T.OrthographicCamera(-4.5,4.5,3,-3,.1,70);
 camera.position.set(0,0,8);camera.updateMatrixWorld();return camera;
};
test("annotation history renames in Chinese, undoes deletion/clear, and forgets disposed surfaces",()=>{
 const old=specimen(new T.PlaneGeometry()),next=specimen(new T.PlaneGeometry());
 const cap=specimen(new T.PlaneGeometry());
 const notes=new SectionNotes(),p=v(.2,.15,0);
 const a=notes.add({mesh:old,local:p},"  左肾  ");
 p.setScalar(64);assert.equal(notes.list[0].local.x,.2);
 const b=notes.add({mesh:cap,local:v()},"切面");
 notes.rename(a,"肾脏外侧");notes.undo();assert.equal(notes.list[0].name,"左肾");
 notes.rename(a,"  ");assert.equal(notes.list[0].name,"左肾");
 notes.remove(a);assert.deepEqual(notes.list.map(n=>n.id),[b]);
 notes.undo();notes.remove();assert.equal(notes.list.length,0);
 notes.undo();assert.equal(notes.list.length,2);
 notes.remap(n=>n.mesh===old?anchorOnShell(next,n.local):undefined);
 assert.deepEqual(notes.list.map(n=>n.id),[a]);assert.equal(notes.list[0].mesh,next);
 notes.undo();assert.equal(notes.list.length,0);assert.equal(notes.canUndo,false);
 assert.equal(anchorOnShell(next,v(0,0,2)),undefined);
});
for(const perspective of [false,true]){
 const name=perspective?"perspective":"parallel";
 test(name+" annotations follow the exact surface, obey clipping, self-occlusion and the other half",()=>{
   const camera=lens(perspective),cube=specimen(new T.BoxGeometry(2,2,2));
   const notes=new SectionNotes(),ray=new T.Raycaster();cube.updateMatrixWorld();
   ray.setFromCamera(new T.Vector2(0,0),camera);
   const hit=surfaceHit(ray,[cube])!;
   notes.add({mesh:cube,local:cube.worldToLocal(hit.point.clone())},"表面");
   const get=(meshes:T.Mesh[]=[cube])=>projectNotes(notes.list,meshes,camera,600,400);
   const initial=get()[0];assert.equal(initial.x,300);assert.equal(initial.y,200);
   cube.rotation.y=.4;cube.position.set(.2,.4,0);cube.updateMatrixWorld();
   camera.zoom=1.45;camera.updateProjectionMatrix();
   const spot=v(0,0,1).applyMatrix4(cube.matrixWorld).project(camera);
   assert.ok(Math.abs(get()[0].x-300*(1+spot.x))<1e-5);
   assert.ok(Math.abs(get()[0].y-200*(1-spot.y))<1e-5);
   const cover=specimen(new T.PlaneGeometry(6,6));cover.position.z=3;cover.updateMatrixWorld();
   assert.equal(get([cube,cover]).length,0);assert.equal(get([]).length,0);
   cube.rotation.y=Math.PI;cube.updateMatrixWorld();assert.equal(get().length,0);
   cube.position.x=40;cube.rotation.y=0;cube.updateMatrixWorld();assert.equal(get().length,0);
 });
 test(name+" dragging a tilted slice holds its grabbed point under the pointer at true grab depth",()=>{
   const camera=lens(perspective);
   camera.position.set(1.3,-2,8);camera.lookAt(0,0,0);camera.updateMatrixWorld();
   const parent=new T.Group();parent.rotation.set(.3,-.4,.6);
   const half=new T.Group();parent.add(half);half.rotation.set(-1,.7,.2);
   const offset=v(.13,-.08,.09),base=v(.6,.5,0);
   half.position.copy(base).add(offset);parent.updateMatrixWorld(true);
   const local=v(-.4,.2,.61),hit=half.localToWorld(local.clone()),start=hit.clone().project(camera);
   const move=dragPlane(camera,parent,hit,offset);
   const next=move(.32,-.26);half.position.copy(base).add(next);
   const end=half.localToWorld(local.clone()).project(camera);
   assert.ok(end.distanceTo(start.clone().add(v(.32,-.26,0)))<1e-9);
   assert.ok(move(0,0).distanceTo(offset)<1e-9);
 });
}
test("offsets belong to their own half, survive isolated study and are ignored by joined lining",()=>{
 const model=new SectionModel({} as Part,{} as Catalog,{} as Studio);
 const plane=new T.Plane(v(1),0);
 model.frame=newFrame(plane,v(),new T.Quaternion(),[new T.BoxGeometry(2,2,2)],false);
 const cap=specimen(new T.PlaneGeometry());cap.material.userData.section=true;
 model.positive.add(cap);
 const place=(angle:number)=>model.position(angle,"pair",model.frame!.rotation);
 place(0);assert.equal(cap.visible,false);
 model.place("positive",v(1,2,3),0);assert.equal(cap.visible,true);
 assert.equal(model.negative.position.length(),0);assert.ok(model.positive.position.equals(v(1,2,3)));
 model.place("negative",v(-.5,.35,0),62);
 const a=model.positive.position.clone(),b=model.negative.position.clone();
 model.position(90,"positive",model.frame.rotation);
 assert.equal(model.negative.visible,false);assert.equal(model.positive.position.length(),0);
 model.showLining(true,62,"pair");assert.equal(cap.visible,false);
 assert.equal(model.positive.position.length()+model.negative.position.length(),0);
 model.showLining(false,62,"pair");assert.equal(cap.visible,true);
 assert.ok(model.positive.position.equals(a)&&model.negative.position.equals(b));
 model.restore();assert.equal(model.rearranged,false);assert.equal(model.frame,undefined);
});

test("every atlas specimen can transfer both exterior anchors to actual clipped shells",async()=>{
 const root=new URL("../public/assets/atlas/study/",import.meta.url);
 const {parts}=JSON.parse(readFileSync(new URL("index.json",root),"utf8")) as IndexData;
 const files=new Map<string,T.Group>();assert.ok(specimens.length>=14);
 for(const item of specimens){
   const file=parts.find(p=>p.id===item.id)!.file;
   if(!files.has(file)){
     const data=readFileSync(new URL("models/"+file+".glb",root));
     const gltf=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength) as ArrayBuffer,"");
     files.set(file,gltf.scene);
   }
   const mesh=files.get(file)!.getObjectByProperty("name",item.id) as T.Mesh;
   const whole=localSpecimen(item.id,mesh.geometry)!;
   const plane=sectionPlane(whole,initialCut(item)),cut=splitShellGeometry(whole,plane);
   assert.ok(cut,item.id);
   for(const side of ["positive","negative"] as const){
     const piece=specimen(cut[side]),p=piece.geometry.getAttribute("position");
     const tri=piece.geometry.index!,point=v();
     for(let k=0;k<3;k++)point.add(v().fromBufferAttribute(p,tri.getX(k)));
     point.divideScalar(3);
     const before=anchorOnShell(specimen(whole),point);
     assert.ok(before,item.id+" "+side);
     const bound=anchorOnShell(piece,before.local);
     assert.ok(bound&&bound.local.distanceTo(point)<.0006,item.id+" "+side);
   }
 }
});
