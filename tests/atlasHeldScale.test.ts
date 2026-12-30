import {test} from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {heldProfile,holdLens} from "../app/atlas/porcine/heldScale";
import {HeldView} from "../app/atlas/porcine/HeldView";
import {SupportMap} from "../app/atlas/porcine/palmSupport";

test("native size against the glove stays fixed as an assembly member is separated and recut",()=>{
 const main=heldProfile(false,true,true,true,2.17/400,400,true);
 const organ=heldProfile(false,true,false,false,2.17/400,64,true);
 const tissue=heldProfile(false,true,false,true,2.17/400,12,true);
 assert.equal(main.factor,organ.factor);assert.equal(organ.factor,tissue.factor);
 assert.equal(main.grip,"open");assert.equal(organ.grip,"nest");
 assert.ok(main.framing>organ.framing&&organ.framing>tissue.framing);
 assert.ok(Math.abs(main.width-120)<1e-6);
 const fit=heldProfile(false,true,false,false,2.17/400,64,false);
 assert.ok(fit.width>organ.width);
 const globe=heldProfile(true,false,true,false,2.17/2,2.8,true);
 const detail=heldProfile(true,false,false,false,2.17/2,.43,true);
 assert.equal(globe.factor,12);assert.equal(detail.factor,globe.factor);
});
test("hand optics leave room for both a whole model and a small fragment at full zoom",()=>{
 for(const aspect of [.23,.49,1,1.6,2.4])for(const radius of [.002,.014,.2,1.4,2.7,5]){
  const lens=holdLens(aspect,Math.max(.042,Math.min(1,radius)),radius);
  assert.ok(Number.isFinite(lens.distance)&&lens.distance>lens.minimum);
  assert.ok(lens.minimum>radius+lens.near);
  assert.ok(lens.near>0);
 }
});
test("local glove response respects an empty space, follows the underside and fully releases",()=>{
 const geo=new T.PlaneGeometry(64,64,40,40);
 const p=geo.attributes.position;
 const c=new T.Float32BufferAttribute(new Float32Array(p.count*3).fill(.95),3);
 geo.setAttribute("color",c);
 const original=c.array.slice(),xy=p.array.slice(),base=20*41+20;
 const support=new SupportMap(geo);
 const stamp=(z:number)=>{
  support.begin();
  for(const side of [-12.8,12.8])for(let y=-6;y<=6;y++)for(let x=-4;x<=4;x++)support.offer(side+x*1.6,y*1.6,z);
  support.resolve(1);
 };
 stamp(-1);
 assert.ok(c.getX(base-8)<.33&&c.getX(base+8)<.33);
 assert.ok(c.getX(base)>.9&&p.getZ(base)===0);
 assert.ok(p.getZ(base+8)<-.6&&p.getZ(base-8)<-.6);
 const first=c.array.slice(),dipped=p.array.slice();stamp(-1);
 assert.deepEqual(c.array,first);assert.deepEqual(p.array,dipped);
 stamp(11);assert.ok(c.getX(base+8)>.65);
 support.begin();support.resolve(0);
 assert.deepEqual(c.array,original);assert.deepEqual(p.array,xy);
 geo.dispose();
});
test("first-person grip turns with the stroke, preserving the hand, handle and tip alignment",()=>{
 const view=new HeldView(true),tool=new T.Group(),at=new T.Vector3(.2,-2,4);
 for(const id of ["scalpel","scissors","forceps"] as const){
  view.present(id,tool,at,true,.3);
  const neutral=tool.quaternion.clone(),hand=view.root.children.find(o=>o.name==="glove.right"&&o.visible)!;
  assert.ok(hand);
  const distance=tool.position.distanceTo(hand.position);
  let vertical:T.Quaternion|undefined;
  for(const motion of [new T.Vector3(0,1,.22),new T.Vector3(0,-1,-.3),new T.Vector3(1,0,-.4),new T.Vector3(.001,0,-.4)]){
   view.present(id,tool,at,true,.3,motion);
   const delta=neutral.angleTo(tool.quaternion);
   assert.ok(delta<.4);
   if(id==="forceps"||Math.abs(motion.x)===.001)assert.ok(delta<1e-6);
   else assert.ok(delta>.16);
   if(!motion.x){
    if(vertical)assert.ok(vertical.angleTo(tool.quaternion)<1e-6);
    else vertical=tool.quaternion.clone();
   }
   assert.ok(tool.position.equals(at));
   assert.ok(tool.quaternion.angleTo(hand.quaternion)<1e-6);
   const axis=new T.Vector3(0,1,0).applyQuaternion(tool.quaternion);
   assert.ok(hand.position.clone().addScaledVector(axis,distance).distanceTo(at)<1e-6);
  }
 }
});
