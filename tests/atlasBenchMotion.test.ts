import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import type {Catalog} from "../app/atlas/catalog";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import {Tray,moveItem,type Fragment} from "../app/atlas/porcine/Tray";
import {Trackball,LayoutMotion,remember} from "../app/atlas/porcine/manipulation";

const V=T.Vector3,U=T.Vector2,Q=T.Quaternion;
const deck=()=>new SpecimenDeck("pig-eye",{} as Catalog);

test("A drag rotates just the held piece in camera coordinates and reverses without drift",async t=>{
 const camera=new Q().setFromAxisAngle(new V(0,0,1),Math.PI/2);
 const tray=new Tray();t.after(()=>tray.dispose());
 assert.ok(await tray.add(deck(),true));
 assert.ok(await tray.add(deck(),true));
 const [first,active]=tray.state.items;
 const start=new U(130,80);
 const ball=new Trackball(camera,240,active.attitude,start);
 const rot=ball.turn(new U(250,80));
 const expected=new Q().setFromAxisAngle(new V(-1,0,0),Math.PI/2).multiply(active.attitude);
 assert.ok(rot.angleTo(expected)<1e-6);
 const moved=moveItem(tray.state.items,active.body,active.xy,0,rot);
 assert.ok(moved);
 assert.equal(moved[0],first);
 assert.ok(active.attitude.angleTo(ball.turn(start))<1e-6);
 tray.commit({items:moved},"turn");
 assert.ok(tray.current.body.group.quaternion.angleTo(expected)<1e-6);
 tray.undo();assert.deepEqual(tray.state.items,[first,active]);
});

function bottom(body:Fragment){
 let z=Infinity;
 const pt=new V();
 for(const node of body.group.children){
  if(!(node instanceof T.Mesh))continue;
  const pos=node.geometry.attributes.position;
  for(let i=0;i<pos.count;i++)z=Math.min(z,pt.fromBufferAttribute(pos,i).applyMatrix4(node.matrixWorld).z);
 }
 return z;
}

for(const mode of ["section","slice","sample"] as const)test(mode+" fragments start aligned, stay above the pad and end exactly in the recorded layout",async t=>{
 const tray=new Tray();t.after(()=>tray.dispose());
 assert.ok(await tray.add(deck(),true));
 const parent=tray.current.body;
 const source=remember(tray.state.items);
 const mark=new V(.15,0,.32),world=parent.point(mark);
 const normal=new V(.32,.38,.86).normalize(),at=new T.Plane(normal,.07);
 if(mode==="section")assert.ok(await tray.cut(at,true));
 if(mode==="slice")assert.ok(await tray.slab(at,.25,true));
 if(mode==="sample")assert.ok(await tray.sample([
  new T.Plane(new V(1,0,0),.18),new T.Plane(new V(-1,0,0),.18),
  new T.Plane(new V(0,1,0),.18),new T.Plane(new V(0,-1,0),.18),
  at
 ],true));
 const rows=tray.state.items;
 const end=rows.map(r=>r.body.group.matrixWorld.clone());
 const flight=new LayoutMotion(source,rows,100,{parent,normal,window:mode==="sample"},700);
 assert.ok(flight.advance(100));
 for(const {body} of rows)assert.ok(body.point(mark).distanceTo(world)<1e-5);
 for(const instant of [174,275,450,540,742]){
  assert.ok(flight.advance(instant));
  for(const {body} of rows){
   assert.ok(bottom(body)>.00399,"piece went below the tray");
   assert.ok(body.native(body.point(mark)).distanceTo(mark)<1e-5);
  }
 }
 assert.equal(flight.advance(800),false);
 flight.end();
 for(const [i,r] of rows.entries())assert.ok(r.body.group.matrixWorld.equals(end[i]));
 tray.undo();assert.ok(tray.current.body.point(mark).distanceTo(world)<1e-5);
});
