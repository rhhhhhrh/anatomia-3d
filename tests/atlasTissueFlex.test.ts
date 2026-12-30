import assert from "node:assert/strict";
import {test} from "node:test";
import * as T from "three";
import {TissueFlex,softSurface} from "../app/atlas/porcine/TissueFlex";
import {Fragment} from "../app/atlas/porcine/Tray";
import type {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";

function material(tissue:string){
 const m=new T.MeshStandardMaterial();m.userData.tissue=tissue;return m;
}
function strip(){
 const deck={id:"frog",assembly:{parts:["frog-wall","frog-liver"]}} as unknown as SpecimenDeck;
 const wall=material("skin"),organ=material("organ");
 const g=new T.PlaneGeometry(4,4,24,24);
 const surfaces=[
  {geometry:g,material:wall,id:"frog-wall",label:"wall"},
  {geometry:g.clone(),material:wall,id:"frog-wall",label:"seam",face:true},
  {geometry:g.clone(),material:organ,id:"frog-liver",label:"organ"}
 ];
 return new Fragment(deck,1,surfaces,[],1);
}
test("pulling a soft region changes only its displayed meshes, preserves seams and follows local marks",()=>{
 const flex=new TissueFlex(),body=strip(),origin=new T.Vector3();
 body.group.scale.setScalar(.4);body.group.rotation.y=.63;
 const [a,b,c]=body.group.children as T.Mesh<T.BufferGeometry>[];
 const [g,h,k]=body.surfaces.map(s=>s.geometry);
 const original=g.attributes.position.array.slice();
 assert.ok(flex.begin(body,"frog-wall",origin));
 assert.notEqual(a.geometry,g);assert.notEqual(b.geometry,h);assert.equal(c.geometry,k);
 flex.move(new T.Vector3(.2,.15,.25));
 const moved=a.geometry.attributes.position;
 const i=12*25+12;
 const position=new T.Vector3().fromBufferAttribute(moved,i);
 assert.ok(position.distanceTo(flex.adjust(body,"frog-wall",origin))<1e-6);
 assert.equal(flex.adjust(body,"frog-liver",origin),origin);
 assert.deepEqual(moved.array,b.geometry.attributes.position.array);
 assert.ok(position.z>.2);
 assert.equal(moved.getZ(0),0);
 assert.deepEqual(g.attributes.position.array,original);
 for(let j=0;j<moved.count;j++){
  const n=new T.Vector3().fromBufferAttribute(a.geometry.attributes.normal,j);
  assert.ok(Math.abs(n.length()-1)<1e-6);
  assert.ok(n.z>0);
 }
 const now=moved.array.slice();flex.move(new T.Vector3(.2,.15,.25));
 assert.deepEqual(now,moved.array);
 flex.release(10);assert.ok(flex.easing);
 flex.relax(175);assert.ok(moved.getZ(i)>0&&moved.getZ(i)<position.z);
 flex.relax(330);assert.equal(flex.active,false);
 assert.equal(a.geometry,g);assert.equal(b.geometry,h);assert.equal(c.geometry,k);
 assert.deepEqual(g.attributes.position.array,original);assert.equal(body.edited,false);
});
test("a severe drag is limited and leaves the projected surface orientation positive",()=>{
 const flex=new TissueFlex(),body=strip();
 assert.ok(flex.begin(body,"frog-wall",new T.Vector3()));
 flex.move(new T.Vector3(99999,0,0));assert.ok(flex.displacement<=.3900001);
 const p=(body.group.children[0] as T.Mesh).geometry.attributes.position;
 for(let j=0;j<25;j++)for(let i=j*25+1;i<j*25+25;i++)assert.ok(p.getX(i)>p.getX(i-1));
 flex.move(new T.Vector3(Infinity,0,1));assert.ok(Number.isFinite(flex.displacement));
 flex.clear();flex.clear();
 assert.equal((body.group.children[0] as T.Mesh).geometry,body.surfaces[0].geometry);
});
test("rigid parts, inactive regions and empty space cannot create a false pull",()=>{
 const flex=new TissueFlex(),body=strip();
 for(const id of ["femur-l","scaphoid-r","talus-l","fish-operculum","bird-radius"])assert.equal(softSurface(id),false);
 for(const tissue of ["bone","feather","shell"])assert.equal(softSurface("a",tissue),false);
 assert.equal(flex.begin(body,undefined,new T.Vector3()),false);
 assert.equal(flex.begin(body,"unknown",new T.Vector3()),false);
 assert.equal(flex.begin(body,"frog-wall",new T.Vector3(19,0,0)),false);
 assert.equal(flex.active,false);
 for(const [i,m] of (body.group.children as T.Mesh[]).entries())assert.equal(m.geometry,body.surfaces[i].geometry);
});
