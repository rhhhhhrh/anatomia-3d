import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {CutReview,matchingCut} from "../app/atlas/porcine/CutReview";
import {HeldView} from "../app/atlas/porcine/HeldView";
import {gloveGeometry} from "../app/atlas/porcine/gloveGeometry";
import {Fragment,type Location} from "../app/atlas/porcine/Tray";
import type {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import {Rasterizer} from "../app/atlas/softwareRaster";

const V=T.Vector3;
test("the left glove carries smooth, finite rest-frame folds in both mesh budgets",()=>{
 for(const compact of [true,false])for(const pose of ["open","cup","nest"] as const){
  const g=gloveGeometry("left",compact,pose);
  const {position:p,normal,color,gloveFold:q}=g.attributes;
  assert.ok(g.index&&q&&q.itemSize===2);
  assert.equal(p.count,q.count);
  assert.ok(q.array.some(x=>x<-.18)&&q.array.some(x=>x>.25));
  for(const a of [p,normal,color,q])assert.ok(a.array.every(Number.isFinite));
  assert.ok(color.array.every(c=>c>.08&&c<=1.25));
  assert.ok(p.count<(compact?35000:100000));
  g.dispose();
 }
 const right=gloveGeometry("right",true);
 assert.ok(!right.hasAttribute("gloveFold"));
 right.dispose();
});

function curvedPair(){
 const plane=new T.Plane(new V(0,0,1),0);
 const deck={id:"pig-eye",eye:{}} as SpecimenDeck;
 const m=new T.MeshStandardMaterial({side:T.DoubleSide});
 const items:Location[]=[false,true].map((inside,i)=>{
  const shell=new T.SphereGeometry(1.18,40,20,0,2*Math.PI,0,Math.PI*.5)
   .rotateX(inside?Math.PI*.5:-Math.PI*.5);
  const face=new T.CircleGeometry(1.18,40);
  const surfaces=[shell,face].map(geometry=>({geometry,material:m,label:"test"}));
  const body=new Fragment(deck,i+1,surfaces,[plane],1,[],[{inside,planes:[plane]}]);
  return {body,attitude:new T.Quaternion().setFromEuler(new T.Euler(.16,.286,-.21)),xy:new T.Vector2(),dish:0};
 });
 const review=new CutReview(matchingCut(items[0].body,items)!,items);
 return review;
}
function depth(subject:T.Object3D,camera:T.PerspectiveCamera){
 const scene=new T.Scene(),obj=subject.clone();
 scene.add(obj);scene.updateMatrixWorld(true);
 const raster=new Rasterizer(),frame=raster.prepare(scene,camera,320,200);
 frame.surfaces.forEach((s,i)=>{raster.project(s);raster.triangles(frame,i,s.first,s.end)});
 return frame.layers[0].z;
}

test("the glove leaves an open small section available at the bench review camera",()=>{
 for(const compact of [true,false]){
  const held=new HeldView(compact),review=curvedPair();
  review.place(held);
  const a=1.6,shot=held.camera(a);
  const k=review.width,eye=shot.position.clone().sub(shot.at);
  const across=new V().crossVectors(new V(0,0,1),eye).normalize();
  shot.at.addScaledVector(across,k*.226);
  const span=k*(.37+.21*review.relative);
  const distance=Math.max(eye.length(),(k+span)/(a*.5));
  const camera=new T.PerspectiveCamera(31,a,shot.near,100);
  camera.up.set(0,0,1);camera.position.copy(shot.at).addScaledVector(eye.normalize(),distance);
  camera.lookAt(shot.at);camera.updateMatrixWorld(true);
  const grip=held.root.getObjectByName("glove.left")!;
  const palm=(grip.children[0] as T.Mesh).geometry;
  const shape=palm.attributes.position.array.slice(),folds=palm.attributes.gloveFold.array.slice();
  const occluder=depth(grip,camera);
  for(const opening of [0,62,100]){
   const tip=review.set(opening,camera.quaternion);
   const visible=depth(review.group,camera);
   let n=0,obscured=0;
   for(let i=0;i<visible.length;i++){
    if(!Number.isFinite(visible[i]))continue;
    n++;if(occluder[i]>visible[i]+.0001)obscured++;
   }
   assert.ok(n>720&&obscured===0,opening+" obscured "+obscured+"/"+n);
   if(opening===100){
    const ray=new T.Raycaster(camera.position,tip.clone().sub(camera.position).normalize());
    assert.ok(!held.covers(ray,camera.position.distanceTo(tip)));
    const tool=new T.Group();held.present("forceps",tool,tip,false,.11);
    assert.ok(tool.position.equals(tip));held.releaseTool();
   }
  }
  review.place(held);
  assert.deepEqual(palm.attributes.position.array,shape);
  assert.deepEqual(palm.attributes.gloveFold.array,folds);
  review.close();held.hide();
 }
});
