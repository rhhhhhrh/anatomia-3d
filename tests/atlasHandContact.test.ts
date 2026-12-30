import {test} from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {leanEye} from "../app/atlas/porcine/HandLens";
import {HeldView} from "../app/atlas/porcine/HeldView";
import {buildBench} from "../app/atlas/porcine/benchAssets";

const V=T.Vector3;
// Find the real tool vertex nearest each landmark, then measure the
// signed distance to the actual triangulated glove, in glove-local units.
function contacts(hand:T.Mesh,tool:T.Group,sites:number[][]){
 const p=hand.geometry.attributes.position,index=hand.geometry.index!.array;
 const targets=sites.map(([x,y,z])=>new V(x,y,z));
 const nearest=targets.map(()=>({q:new V(),d:Infinity}));
 const inv=hand.matrixWorld.clone().invert(),v=new V();
 tool.traverseVisible(m=>{
  if(!(m instanceof T.Mesh))return;
  const world=inv.clone().multiply(m.matrixWorld),a=m.geometry.attributes.position;
  for(let j=0;j<a.count;j++){
   v.fromBufferAttribute(a,j).applyMatrix4(world);
   for(let i=0;i<targets.length;i++){
    const r=v.distanceToSquared(targets[i]);
    if(r<nearest[i].d){nearest[i].d=r;nearest[i].q.copy(v)}
   }
  }
 });
 const t=new T.Triangle(),normal=new V();
 return nearest.map(({q,d})=>{
  assert.ok(d<4,"tool landmark no longer near the grip");
  let gap=Infinity;
  for(let i=0;i<index.length;i+=3){
   t.a.fromBufferAttribute(p,index[i]);t.b.fromBufferAttribute(p,index[i+1]);t.c.fromBufferAttribute(p,index[i+2]);
   t.closestPointToPoint(q,v).sub(q);
   if(v.lengthSq()<gap*gap)gap=v.length()*(v.dot(t.getNormal(normal))>0?-1:1);
  }
  return gap;
 });
}

test("handles clear the palm, fingertips follow the forceps and switching back restores the flat grip",()=>{
 const view=new HeldView(true),{tools}=buildBench(),target=new V(.34,-1.6,3.5);
 function grip(id:"scalpel"|"scissors"|"forceps",jaw:number){
  const obj=tools[id];
  if(id==="forceps")for(const arm of obj.children)if(arm instanceof T.Group)
   arm.rotation.z=(arm.name.endsWith("right")?1:-1)*.016*jaw;
  view.present(id,obj,target,true,jaw,new V(.2,-.8,.11));
  obj.updateWorldMatrix(true,true);view.root.updateMatrixWorld(true);
  const wrist=view.root.children.find(x=>x.visible&&x.name==="glove.right")!;
  assert.ok(obj.position.equals(target)&&obj.quaternion.angleTo(wrist.quaternion)<1e-6);
  return wrist.children[0] as T.Mesh;
 }
 const flat=grip("scalpel",.16),g=flat.geometry;
 const position=g.attributes.position as T.BufferAttribute,normal=g.attributes.normal;
 const start=position.array.slice();
 const [web,...pads]=contacts(flat,tools.scalpel,[[-4,-32,3],[-5.85,23.5,1.27],[4.2,23.5,2.9],[5.27,19.13,-2.4]]);
 assert.ok(web>-.4&&pads.every(x=>Math.abs(x)<.5),[web,...pads].join());
 for(const jaw of [.11,.7]){
  const hand=grip("forceps",jaw),version=position.version;
  const [gap,...tips]=contacts(hand,tools.forceps,[[-6.5,-29,4.1],[-8+1.8*jaw,14,3],[5.36-1.95*jaw,24.55,3.34],[7.43-1.85*jaw,18.64,-3.52]]);
  assert.ok(gap>-.4&&tips.every(x=>Math.abs(x)<.5),[gap,...tips].join());
  assert.ok(normal.array.every(Number.isFinite)&&position.array.some((v,i)=>v!==start[i]));
  grip("forceps",jaw);
  assert.equal(position.version,version);
 }
 const scissors=grip("scissors",.7);
 const [ shank,ring ]=contacts(scissors,tools.scissors,[[17.45,30.45,-1.79],[-16.76,-7.56,1.74]]);
 assert.ok(shank>-.55&&ring>-.55);
 assert.equal(grip("scalpel",.16).geometry,g);
 assert.deepEqual(position.array,start);
});

test("a change of eye position moves the elbow aside while retaining the same grasp and working tip",()=>{
 const view=new HeldView(true),{tools}=buildBench();
 const at=new V(.64,-1.94,3.87);
 const look=view.camera(1.6);
 const cameraAt=leanEye(look.at,look.position.clone(),{side:42,lift:-24});
 for(const tool of ["scalpel","forceps","scissors"] as const){
  const instrument=tools[tool];
  view.present(tool,instrument,at,false,.11);
  const wrist=view.root.children.find(o=>o.name==="glove.right"&&o.visible)!;
  const relative=()=>{
   instrument.updateMatrixWorld(true);view.root.updateMatrixWorld(true);
   return wrist.matrixWorld.clone().invert().multiply(instrument.matrixWorld).elements;
  };
  const base=relative(),pose=wrist.position.clone();
  for(const [side,lift] of [[42,-24],[19,3],[-22,10],[36,-6],[0,0]]){
   view.clearSight(side,lift);
   assert.ok(instrument.position.distanceTo(at)<1e-9);
   assert.ok(relative().every((c,i)=>Math.abs(c-base[i])<1e-8));
   if(side===42){
    const ray=new T.Raycaster(cameraAt,at.clone().sub(cameraAt).normalize(),.001,at.distanceTo(cameraAt));
    assert.equal(ray.intersectObject(wrist,true).length,0,tool);
   }
  }
  assert.ok(pose.distanceTo(wrist.position)<1e-8);
  view.releaseTool();
  view.clearSight(42,-24);
  assert.equal(wrist.visible,false);
  assert.ok(pose.distanceTo(wrist.position)<1e-8);
  view.clearSight(0,0);
 }
});
