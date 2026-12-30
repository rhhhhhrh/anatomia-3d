import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {StrokeRelief} from "../app/atlas/porcine/StrokeRelief";
import {SurfacePress} from "../app/atlas/porcine/SurfacePress";
import {Fragment} from "../app/atlas/porcine/Tray";
import type {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";

const V=T.Vector3,front=new V(0,0,4);
const a=new V(-1.15,0,0),m=new V(0,0,0),b=new V(1.15,0,0);
function patch(){
 const g=new T.PlaneGeometry(4,4,11,11);
 const p=g.attributes.position;
 const color=new Float32Array(p.count*4).fill(.8);
 for(let i=0;i<p.count;i++)color[i*4+3]=.25;
 g.setAttribute("color",new T.BufferAttribute(color,4));
 g.setAttribute("rest",p.clone());
 const skin=new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true});
 skin.userData.tissue="skin";
 return {g,skin,node:new T.Mesh<T.BufferGeometry>(g,skin)};
}
function at(node:T.Mesh<T.BufferGeometry>,x=0,y=0){
 const p=new T.Raycaster(new V(x,y,4),new V(0,0,-1)).intersectObject(node,false)[0];
 assert.ok(p);return p;
}

test("a live gesture refines a true mesh groove and interpolates all native attributes",()=>{
 const {g,node,skin}=patch(),trace=new StrokeRelief();
 const p=g.attributes.position,original=p.array.slice(),indices=g.index!.array.slice();
 assert.ok(trace.show(node,g,a,b,m,front,20,80));
 const display=node.geometry;
 assert.notEqual(display,g);
 assert.equal(node.material,skin);
 assert.ok(display.drawRange.count>indices.length);
 const low=at(node,.02,.001);
 assert.ok(low.point.z<-.055);
 assert.ok(Math.abs(low.uv!.x-.505)<.00001);
 assert.ok(at(node,.05,.115).point.z>0);
 assert.equal(at(node,0,1).point.z,0);
 assert.equal(at(node,-1.71).point.z,0);
 const {color,position,normal,rest}=display.attributes;
 const ids=display.index!.array;
 for(let i=0;i<display.drawRange.count;i++){
  const j=ids[i];
  assert.ok(Math.abs(color.getW(j)-.25)<1e-5);
  assert.ok(Math.abs(new V().fromBufferAttribute(normal,j).length()-1)<.0001);
  assert.ok(Math.abs(position.getX(j)-rest.getX(j))<.00001);
  assert.ok(Math.abs(position.getY(j)-rest.getY(j))<.00001);
  assert.equal(rest.getZ(j),0);
 }
 for(let k=-30;k<30;k++)at(node,k*.035,(k%6)*.022);
 // Move across the first groove. There must not be any permanent dent.
 assert.ok(trace.show(node,g,new V(0,-1,0),new V(0,1,0),m,front,20,80));
 assert.equal(node.geometry,display);
 assert.equal(at(node,.56,0).point.z,0);
 assert.ok(at(node,0,.56).point.z<-.01);
 assert.ok(!trace.show(node,g,a,b,new V(0,0,2),front,20,80));
 assert.equal(node.geometry,g);
 assert.deepEqual(p.array,original);assert.deepEqual(g.index!.array,indices);
 assert.equal(trace.active,false);
 trace.clear();trace.clear();
});

test("pressure is restored before querying the native contact and never enters snapshots",()=>{
 const {g,skin}=patch();
 const body=new Fragment({id:"pig-eye"} as SpecimenDeck,3,[{geometry:g,id:"sclera",label:"shell",material:skin}],[],1);
 const mesh=body.group.children[0] as T.Mesh<T.BufferGeometry>;
 const trace=new StrokeRelief(),press=new SurfacePress();
 const end=new V(.91,.03,0);
 assert.ok(press.touch(body,"sclera",end,new V(0,0,-1),"scalpel"));
 const touched=mesh.geometry;assert.notEqual(touched,g);
 assert.ok(trace.show(mesh,g,a,end,m,front,12,44));
 assert.notEqual(mesh.geometry,touched);
 assert.equal(body.surfaces[0].geometry,g);
 assert.ok(at(mesh).point.z<0);
 trace.rest();assert.equal(mesh.geometry,touched);
 assert.equal(press.rest(()=>at(mesh,end.x,end.y)).point.z,0);
 assert.equal(mesh.geometry,touched);
 assert.ok(trace.show(mesh,g,a,end,m,front,12,44));
 let disposed=0;
 mesh.geometry.addEventListener("dispose",()=>disposed++);
 trace.clear();press.clear();
 assert.equal(disposed,1);assert.equal(mesh.geometry,g);
 assert.equal(at(mesh).point.z,0);
});

test("invalid, end-on or hidden contacts cannot keep a previous live patch",()=>{
 const {g,node}=patch(),trace=new StrokeRelief();
 assert.ok(trace.show(node,g,a,b,m,front,24,100));
 assert.equal(trace.show(node,g,a,b,m,new V(6,0,.1),24,100),false);
 assert.equal(node.geometry,g);
 assert.equal(trace.show(node,g,a,a,m,front,24,100),false);
 assert.equal(trace.show(node,g,a,b,m,front,NaN,100),false);
 node.visible=false;
 assert.equal(trace.show(node,g,a,b,m,front,24,100),false);
 assert.equal(node.geometry,g);trace.clear();
});

test("a multi-material exterior deforms continuously and releases unused draw surfaces",()=>{
 const left=patch(),right=patch(),third=patch(),trace=new StrokeRelief();
 left.g.translate(-2,0,0);right.g.translate(2,0,0);
 third.node.visible=false;
 const pieces=[left,right,third,left].map(p=>({mesh:p.node,source:p.g}));
 assert.ok(trace.showLayers(pieces,a,b,m,front,20,80));
 const west=at(left.node,-.001).point.z,east=at(right.node,.001).point.z;
 assert.ok(west<-.06&&Math.abs(west-east)<1e-4);
 assert.equal(third.node.geometry,third.g);
 const l=left.node.geometry,r=right.node.geometry;
 let disposed=0;
 for(const g of [l,r])g.addEventListener("dispose",()=>disposed++);
 trace.rest();assert.equal(left.node.geometry,left.g);assert.equal(right.node.geometry,right.g);
 assert.ok(trace.showLayers([pieces[1]],a,b,m,front,20,80));
 assert.equal(disposed,1);assert.equal(right.node.geometry,r);
 assert.equal(left.node.geometry,left.g);
 trace.clear();assert.equal(disposed,2);assert.equal(right.node.geometry,right.g);
});
