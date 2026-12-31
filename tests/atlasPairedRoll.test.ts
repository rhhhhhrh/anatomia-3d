import {test} from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {rollingEdge,rollIntoHand} from "../app/atlas/porcine/pairedRoll";

const V=T.Vector3;

test("a rim vertex, not the bulge or the box, stays on its mate during first lift",()=>{
 const plane=new T.Plane(new V(0,1,0),-.7);
 const centre=new V(.47,1.12,-.3),offset=new V(-2,.2,-1.3);
 const piece=new T.Group();
 const anchors=[new V(-1,.7,-3),new V(3,.7,-2),new V(1,.7,8),new V(6,1,0)];
 const geo=new T.BufferGeometry().setFromPoints(anchors);
 const mesh=new T.Mesh(geo,new T.MeshBasicMaterial());mesh.userData.surface=true;
 mesh.position.copy(centre).negate();piece.add(mesh);
 const rim=rollingEdge(plane,piece,centre,new V(1,.03,0),10);
 assert.ok(rim);
 assert.ok(rim.point.distanceTo(anchors[1].clone().sub(centre))<1e-6);
 const step=(t:number)=>{
  piece.position.copy(offset).addScaledVector(new V(1,1,0),5*t);
  piece.quaternion.setFromAxisAngle(new V(1,0,0),2*t);
  rollIntoHand(rim,offset,piece,t);
  piece.updateMatrixWorld(true);
  return piece.matrixWorld.clone()
 };
 for(const t of [0,.03,.15,.32,.40]){
  const m=step(t);
  assert.ok(rim.point.clone().applyMatrix4(m).distanceTo(rim.point.clone().add(offset))<1e-8);
  if(t>.1)assert.ok(anchors[0].clone().sub(centre).applyMatrix4(m).y>offset.y+rim.point.y);
 }
 const before=step(.517);step(.92);step(.024);assert.ok(step(.517).equals(before));
 assert.ok(step(0).equals(new T.Matrix4().makeTranslation(offset.x,offset.y,offset.z)));
 step(1);assert.ok(piece.position.distanceTo(offset.clone().add(new V(5,5,0)))<1e-9);
 assert.equal(rollingEdge(plane,piece,centre,new V(0,1,0),10),undefined);
 assert.equal(rollingEdge(new T.Plane(new V(0,1,0),-3),piece,centre,new V(1,0,0),10),undefined);
 assert.deepEqual(centre.toArray(),[.47,1.12,-.3]);
 geo.dispose();mesh.material.dispose();
});
