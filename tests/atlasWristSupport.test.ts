import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import type {Catalog} from "../app/atlas/catalog";
import {disposeTree} from "../app/atlas/porcine/BenchViewport";
import {HeldView} from "../app/atlas/porcine/HeldView";
import {Tray} from "../app/atlas/porcine/Tray";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";

test("the supporting wrist shares a bounded turn without steering the camera, centre or saved pose",async()=>{
 const deck=new SpecimenDeck("pig-eye",{} as Catalog);
 deck.eye!.prepare("cpu");
 const tray=new Tray(),held=new HeldView(true);
 try{
  assert.ok(await tray.add(deck,true));
  const row=tray.current,{body}=row;
  const original=row.attitude.clone(),V=T.Vector3;
  const axis=new V(.7,.65,.3).normalize();
  held.place(row);
  const hand=held.root.getObjectByName("glove.left")!;
  const neutral=hand.quaternion.clone(),start=hand.matrixWorld.clone(),eye=held.camera(1.6);
  const at=body.point(new V()),a=new V(-.13,.22,.75),first=body.point(a);
  const turn=new T.Quaternion().setFromAxisAngle(axis,Math.PI/2);
  const rotated=turn.clone().multiply(original);
  held.place(row,undefined,rotated);
  assert.ok(neutral.angleTo(hand.quaternion)>.11);
  assert.ok(neutral.angleTo(hand.quaternion)<.21);
  assert.ok(body.point(new V()).distanceTo(at)<1e-9);
  assert.ok(body.point(a).distanceTo(first.sub(at).applyQuaternion(turn).add(at))<1e-9);
  assert.ok(row.attitude.equals(original));assert.deepEqual(held.camera(1.6),eye);
  const posed=hand.matrixWorld.clone(),dir=at.clone().sub(eye.position).normalize();
  const ray=new T.Raycaster(eye.position,dir),hit=ray.intersectObject(hand.children[0],false)[0];
  assert.ok(hit);
  assert.ok(held.covers(ray,hit.distance+.015));
  assert.ok(!held.covers(ray,hit.distance-.015));
  const {x,y,z,w}=rotated;
  held.place(row,undefined,new T.Quaternion(-x,-y,-z,-w));
  assert.ok(hand.matrixWorld.equals(posed));
  held.place(row,undefined,new T.Quaternion().setFromAxisAngle(axis,Math.PI*2).multiply(original));
  assert.ok(neutral.angleTo(hand.quaternion)<1e-6);
  assert.ok(tray.turn(axis,Math.PI/2));
  held.place(tray.current);assert.ok(hand.matrixWorld.equals(posed));
  tray.undo();held.place(tray.current);assert.ok(hand.matrixWorld.equals(start));
  tray.redo();held.place(tray.current);assert.ok(hand.matrixWorld.equals(posed));
 }finally{disposeTree(held.root);tray.dispose()}
});
