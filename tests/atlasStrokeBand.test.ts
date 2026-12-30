import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {StrokeRelief} from "../app/atlas/porcine/StrokeRelief";

test("faces spanning the entire band still refine if all of their vertices are outside it",()=>{
 const V=T.Vector3;
 const a=new V(-.85,0,0),b=new V(.85,0,0),m=new V(),eye=new V(0,0,4);
 const trial=(g:T.BufferGeometry)=>{
  const mesh=new T.Mesh(g,new T.MeshBasicMaterial({side:T.DoubleSide}));
  const groove=new StrokeRelief();
  const p=g.attributes.position;
  for(let i=0;i<p.count;i++)assert.ok(Math.abs(p.getY(i))>.2);
  const original=p.array.slice();
  assert.ok(groove.show(mesh,g,a,b,m,eye,12,30));
  const depth=(y:number)=>new T.Raycaster(new V(.001,y,4),new V(0,0,-1)).intersectObject(mesh,false)[0].point.z;
  const z=depth(.002);
  assert.ok(z<-.03);
  assert.equal(depth(-1.4),0);
  assert.equal(depth(1.4),0);
  groove.clear();
  assert.equal(mesh.geometry,g);assert.deepEqual(p.array,original);
  return z;
 };
 const base=new T.PlaneGeometry(4,4,8,5);
 const ref=trial(base);
 const expanded=base.toNonIndexed();
 assert.equal(trial(expanded),ref);
 const p=expanded.attributes.position;
 const arr=new Float32Array(p.count*4);
 for(let i=0;i<p.count;i++)arr.set([77,p.getX(i),p.getY(i),p.getZ(i)],4*i);
 expanded.setAttribute("position",new T.InterleavedBufferAttribute(new T.InterleavedBuffer(arr,4),3,1));
 assert.equal(trial(expanded),ref);
});
