import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import type {Catalog} from "../app/atlas/catalog";
import {CutReview,matchingCut} from "../app/atlas/porcine/CutReview";
import {HeldView} from "../app/atlas/porcine/HeldView";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import {Tray} from "../app/atlas/porcine/Tray";
import {projectFrame} from "../app/atlas/porcine/HandLens";

const V=T.Vector3;
test("the lifted eye shell clears the native section in both directions while the grip follows it",async()=>{
 const compact=true,deck=new SpecimenDeck("pig-eye",{} as Catalog);
 deck.eye!.prepare("cpu");
 const tray=new Tray();
 assert.ok(await tray.add(deck,compact));
 const held=new HeldView(compact),body=tray.current!.body;
 held.place(tray.current!);
 const camera=new T.PerspectiveCamera(31,1.6,.03,100);
 camera.up.set(0,0,1);
 const shot=held.camera(camera.aspect);
 camera.position.copy(shot.position);camera.lookAt(shot.at);camera.updateMatrixWorld(true);
 projectFrame(camera,{scale:1/(.82*.82),x:.5,y:.5});
 const origin=body.native(camera.position);
 function point(x:number,y:number){
  const ray=new T.Raycaster();
  ray.setFromCamera(new T.Vector2(2*x-1,1-2*y),camera);
  return body.native(ray.ray.at(1,new V())).sub(origin);
 }
 // Screen-space lines through the actual held specimen, including one off centre.
 const cuts=[[.5,.25,.5,.7],[.5,.7,.5,.25],[.425,.25,.425,.7]].map(([x,y,u,v])=>
  new T.Plane().setFromNormalAndCoplanarPoint(point(x,y).cross(point(u,v)).normalize(),origin));
 for(const plane of cuts){
  assert.ok(await tray.cut(plane,compact));
  const pair=matchingCut(tray.current!.body,tray.state.items)!;
  const review=new CutReview(pair,tray.state.items);
  review.place(held);
  const base=review.group.children.find(m=>m.userData.fragment===pair.base[0].body.uid)!;
  const lifted:T.Mesh[]=[];
  review.group.traverse(m=>{
   if(m instanceof T.Mesh&&m.userData.fragment===pair.loose[0].body.uid&&m.userData.surface?.primary)lifted.push(m);
  });
  assert.ok(base&&lifted.length);
  const source=new V().fromBufferAttribute(lifted[0].geometry.attributes.position,0);
  const fixed={local:source,caption:"",body:pair.loose[0].body.uid,uid:1};
  review.set(0,camera.quaternion);
  const closed=review.mark(fixed)!;
  const pad=held.root.getObjectByName("glove.left")!.children[0] as T.Mesh<T.BufferGeometry>;
  const {position:points,color}=pad.geometry.attributes;
  const rest=points.array.slice(),shadow=color.array.slice();
  const palm=pad.matrixWorld.clone();
  const open=review.set(90,camera.quaternion);
  // Lifting a piece must move its shadow without moving the wrist.
  let changed=0;
  for(let i=0;i<color.count;i++)if(Math.abs(color.getX(i)-shadow[i*3])>.025)changed++;
  assert.ok(changed>12,"the raised shell left a frozen contact field");
  assert.ok(palm.equals(pad.matrixWorld));
  const openColor=color.array.slice();
  for(const percent of [44,50,56,58,62,66,71,60,49]){
   review.set(percent,camera.quaternion);
   const inverse=base.matrixWorld.clone().invert();
   const p=new V();let low=Infinity;
   for(const mesh of lifted){
    const toBase=inverse.clone().multiply(mesh.matrixWorld);
    const pos=mesh.geometry.attributes.position;
    for(let i=0;i<pos.count;i++){
     p.fromBufferAttribute(pos,i).applyMatrix4(toBase);
     low=Math.min(low,plane.distanceToPoint(p));
    }
   }
   assert.ok(low>=-1e-6,percent+" shell behind native plane by "+(-low));
   assert.ok(review.mark(fixed)!.distanceTo(lifted[0].localToWorld(source.clone()))<1e-8);
  }
  review.set(0,camera.quaternion);
  assert.ok(review.mark(fixed)!.distanceTo(closed)<1e-8);
  assert.deepEqual(color.array,shadow);assert.deepEqual(points.array,rest);
  assert.ok(review.set(90,camera.quaternion).distanceTo(open)<1e-8);
  assert.deepEqual(color.array,openColor);
  review.close();tray.undo();held.place(tray.current!);
 }
 held.hide();tray.dispose();
});
