import {test} from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {gloveGeometry} from "../app/atlas/porcine/gloveGeometry";
import {SupportMap} from "../app/atlas/porcine/palmSupport";
import type {Catalog} from "../app/atlas/catalog";
import {HeldView} from "../app/atlas/porcine/HeldView";
import {Tray} from "../app/atlas/porcine/Tray";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import {disposeTree} from "../app/atlas/porcine/BenchViewport";

test("a curled tip over the projection of a small piece does not lift it off the palm",()=>{
 const g=new T.BufferGeometry();
 g.setAttribute("position",new T.Float32BufferAttribute([0,0,3, -14.4,1.6,25],3));
 g.setAttribute("color",new T.Float32BufferAttribute(new Float32Array(6).fill(1),3));
 const support=new SupportMap(g);
 support.offer(0,0,-9.7);
 assert.equal(support.seat(11.7,"nest"),11.7);
 support.offer(-14.4,1.6,-3.6);
 assert.ok(Math.abs(support.seat(17.7,"nest")-11.6)<.001);
 assert.ok(Math.abs(support.seat(17.7,"cup")-11.6)<.001);
 assert.equal(support.seat(17.7,"open"),17.7);
 const reset=support.recall();
 support.begin();support.offer(-14.4,1.6,-3.6);
 assert.equal(support.seat(17.7,"nest"),17.7);
 reset();assert.ok(Math.abs(support.seat(17.7,"nest")-11.6)<.001);
 g.dispose();
});

test("the underside of a turned half eye meets the palm without moving the native shell",async()=>{
 const V=T.Vector3,deck=new SpecimenDeck("pig-eye",{} as Catalog);
 const tray=new Tray(),held=new HeldView(true);
 try{
  deck.eye!.prepare("cpu");
  assert.ok(await tray.add(deck,true));
  assert.ok(await tray.cut(new T.Plane(new V(0,0,1),0),true));
  const row=tray.state.items.find(r=>r.body.constraints[0].normal.z<0)!;
  const pose=new T.Quaternion().setFromAxisAngle(new V(0,1,0),-1.1);
  const stored=row.attitude.clone();
  held.place(row,undefined,pose);
  const hand=held.root.getObjectByName("glove.left")!;
  const up=new V(0,0,1).applyQuaternion(hand.quaternion);
  // Opposed rays meet the actual two meshes in a shared glove column.
  const from=(z:number)=>hand.localToWorld(new V(-8,-5,z));
  const pad=new T.Raycaster(from(70),up.clone().negate()).intersectObject(hand.children[0],false)[0];
  const shell=new T.Raycaster(from(-60),up).intersectObject(row.body.group,true)[0];
  assert.ok(pad&&shell);
  const gap=hand.worldToLocal(shell.point).z-hand.worldToLocal(pad.point).z;
  assert.ok(Math.abs(gap)<.85,"support gap "+gap);
  assert.ok(row.attitude.equals(stored)&&row.body.group.quaternion.equals(pose));
  assert.ok(row.body.point(row.body.center).distanceTo(held.center)<1e-8);
 }finally{disposeTree(held.root);tray.dispose()}
});

test("the spread glove gives a low support to narrow appendages, with clearance for a rotating broad shell",()=>{
 const V=T.Vector3;
 const mat=new T.MeshBasicMaterial({side:T.DoubleSide});
 const spread=new T.Mesh(gloveGeometry("left",true,"open"),mat);
 for(const [x,y,min,max] of [[-60,14,6,11],[38,47,1,6],[14,65,2,7]]){
  const hit=new T.Raycaster(new V(x,y,82),new V(0,0,-1)).intersectObject(spread,false)[0];
  assert.ok(hit&&hit.point.z>min&&hit.point.z<max,JSON.stringify({x,y,z:hit?.point.z}));
 }
 const cup=new T.Mesh(gloveGeometry("left",true,"cup"),mat);
 const edge=new T.Raycaster(new V(0,-7,34),new V(-1,0,0)).intersectObject(cup,false)[0];
 assert.ok(edge&&edge.distance>38&&edge.distance<45);
 spread.geometry.dispose();cup.geometry.dispose();mat.dispose();
});
