import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import type {Catalog} from "../app/atlas/catalog";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import {Tray,moveItem} from "../app/atlas/porcine/Tray";
import {atDepth,outline,planWindow} from "../app/atlas/porcine/windowPlan";

const V=T.Vector3,P=T.Vector2;
const eye=new V(0,0,5),contact=new V(0,0,1);
const click=outline([new P(0,0)],.31);
const rays=click.map(p=>new V(p.x,p.y,-4));
const plan=planWindow(eye,contact,rays,()=>-1)!;

test("Resizing keeps its anchor, depth and clipping walls in the original model frame",()=>{
 const original=plan.rim.map(v=>v.clone());
 for(const [value,expected] of [[NaN,1],[5,.25],[40,.4],[100,1],[137,1.37],[200,1.6]]){
  const {rim,base,cell}=atDepth(plan,38,value);
  assert.ok(Math.abs(cell.at(-1)!.distanceToPoint(contact)-.76)<1e-7);
  for(const [i,p] of rim.entries()){
   assert.ok(Math.abs(p.distanceTo(plan.center)-original[i].distanceTo(plan.center)*expected)<1e-7);
   assert.ok(Math.abs(cell[i].distanceToPoint(p))<1e-7);
   assert.ok(Math.abs(cell[i].distanceToPoint(base[i]))<1e-7);
   assert.ok(Math.abs(cell.at(-1)!.distanceToPoint(base[i]))<1e-7);
   assert.ok(cell[i].distanceToPoint(contact)>0);
  }
 }
 assert.deepEqual(plan.rim,original);
});

test("Loop, stroke, tap and invalid input produce bounded contours",()=>{
 assert.equal(click.length,8);
 const slot=outline([new P(-5,-3),new P(61,30)],12);
 assert.equal(slot.length,6);
 const loop=Array.from({length:235},(_,i)=>new P(54*Math.cos(i*.035),67*Math.sin(i*.035)));
 const polygon=outline(loop,10);
 assert.ok(polygon.length>=6&&polygon.length<=8);
 assert.deepEqual(outline([],10),[]);
 assert.deepEqual(outline([new P(NaN,1)],1),[]);
 assert.equal(planWindow(eye,contact,[rays[1],rays[1],rays[0]],()=>-1),undefined);
 assert.equal(planWindow(eye,contact,rays,()=>1),undefined);
});
test("Projected window matches both boundaries independently of the chosen depth",()=>{
 const near=atDepth(plan,5),far=atDepth(plan,75);
 assert.equal(far.cell.length,9);
 assert.ok(Math.abs(near.base[1].z-.9)<1e-7);
 assert.ok(Math.abs(far.base[1].z+.5)<1e-7);
 for(const [i,p] of far.base.entries()){
  const ray=p.clone().sub(eye).normalize();
  assert.ok(ray.distanceTo(rays[i].clone().normalize())<1e-6);
  assert.ok(far.cell.every(face=>face.distanceToPoint(p)>-1e-7));
  const hit=plan.rim[i];
  assert.ok(Math.abs(far.cell[i].distanceToPoint(hit))<1e-7);
 }
 assert.ok(atDepth(plan,100).base[0].z< -1);
});
test("Localized sampling carries surface marks, survives recutting and restores on undo",async t=>{
 const tray=new Tray();
 t.after(()=>tray.dispose());
 await tray.add(new SpecimenDeck("pig-eye",{} as Catalog),true);
 tray.mark(new V(0,0,1.04),"centre");
 tray.mark(new V(.7,.2,.64),"edge");
 const original=tray.state;
 const stop=new AbortController();
 await assert.rejects(tray.sample(atDepth(plan,35).cell,true,()=>stop.abort(),stop.signal),{name:"AbortError"});
 assert.equal(tray.state,original);
 const cell=atDepth(plan,35).cell;
 assert.ok(await tray.sample(cell,true));
 const saved=tray.state;
 const {items,marks}=saved;
 assert.equal(tray.cuts,1);
 assert.equal(marks[0].body,tray.current.body.uid);
 assert.equal(marks[1].body,items[0].body.uid);
 assert.equal(items[0].body.holes.length,1);
 assert.equal(items[1].body.constraints.length,9);
 assert.equal(items[1],tray.current);
 const inDish=moveItem(items,items[0].body,new P(),1);
 assert.ok(inDish);
 tray.commit({items:inDish},"dock");assert.equal(tray.state.items[0].dish,1);
 tray.undo();assert.equal(tray.state,saved);
 tray.select(items[0].body.uid);
 assert.ok(await tray.cut(new T.Plane(new V(0,1,0),0),true));
 assert.equal(tray.state.items.length,3);
 for(const item of tray.state.items.slice(0,2)){
  assert.equal(item.body.holes.length,1);
  for(const f of item.body.surfaces.filter(s=>s.face)){
   const p=f.geometry.attributes.position,q=new V();
   const idx=f.geometry.index;
   for(let j=0;j<(idx?.count??p.count);j++){
    q.fromBufferAttribute(p,idx?idx.getX(j):j);
    assert.ok(cell.some(side=>side.distanceToPoint(q)<1e-5),"section filled a previously empty pocket");
   }
  }
 }
 tray.undo();tray.undo();assert.equal(tray.state,original);
 tray.redo();assert.equal(tray.state.items[0].body,items[0].body);
});
