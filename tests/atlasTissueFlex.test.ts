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

test("paired forceps compress along the local jaw tangent and release both impressions",()=>{
 const body=strip(),[a,b,c]=body.group.children as T.Mesh<T.BufferGeometry>[];
 const origin=new T.Vector3(),flex=new TissueFlex(),out=new T.Vector3(0,0,1);
 const span=new T.Vector3(.26,0,.12),lift=new T.Vector3(0,0,.25);
 const grip={across:span,sight:out,surface:a};
 assert.ok(flex.begin(body,"frog-wall",origin,grip));
 const mark=(x:number,y:number,z=0)=>flex.adjust(body,"frog-wall",new T.Vector3(x,y,z));
 const x=1/6;
 flex.move(lift);
 const left=mark(-x,0),right=mark(x,0),top=mark(0,x);
 assert.ok(right.x<x-.01&&right.x>0);assert.equal(top.y,x);
 assert.ok(right.z<top.z-.005);
 assert.ok(Math.abs(left.z-right.z)<1e-10&&Math.abs(left.x+right.x)<1e-10);
 assert.deepEqual(mark(0,0),lift);assert.deepEqual(mark(1,1),new T.Vector3(1,1,0));
 assert.equal(flex.adjust(body,"frog-liver",origin),origin);
 assert.equal(c.geometry,body.surfaces[2].geometry);
 const p=a.geometry.attributes.position,n=a.geometry.attributes.normal;
 assert.deepEqual(p.array,b.geometry.attributes.position.array);
 for(const i of [12*25+13,11*25+13,12*25+14,13*25+10]){
  const rest=new T.Vector3().fromBufferAttribute(body.surfaces[0].geometry.attributes.position,i);
  const {x,y}=rest,d=1e-5;
  const dx=mark(x+d,y).sub(mark(x-d,y)),dy=mark(x,y+d).sub(mark(x,y-d));
  assert.ok(dx.cross(dy).normalize().dot(new T.Vector3().fromBufferAttribute(n,i))>.99999);
  assert.ok(mark(x,y).distanceTo(new T.Vector3().fromBufferAttribute(p,i))<1e-6);
 }
 const snapshot=p.array.slice();
 flex.move(lift);assert.deepEqual(snapshot,p.array);
 flex.release(0);flex.relax(240);
 assert.ok(mark(x,0).x>right.x&&mark(x,0).x<=x);
 flex.relax(320);assert.ok(!flex.active);
 assert.deepEqual(mark(x,0),new T.Vector3(x,0,0));
 assert.ok(flex.begin(body,"frog-wall",origin,{...grip,across:span.clone().negate()}));
 flex.move(lift);assert.deepEqual(a.geometry.attributes.position.array,snapshot);
 flex.clear();
});
test("a tilted pull retains positive local volume and a degenerate grip has no directional strain",()=>{
 const body=strip(),surface=body.group.children[0] as T.Mesh;
 const flex=new TissueFlex(),at=new T.Vector3(),sight=new T.Vector3(.23,0,.82);
 const across=new T.Vector3(.2,-.15,.04),axis=across.clone().setZ(0).normalize();
 assert.ok(flex.begin(body,"frog-wall",at,{surface,across,sight}));
 const p=(v:T.Vector3)=>flex.adjust(body,"frog-wall",v);
 const d=1e-5;
 for(const motion of [axis,sight,new T.Vector3(.7,-.4,-.8)]){
  flex.move(motion.clone().multiplyScalar(5));
  for(let i=-6;i<=6;i++)for(let j=-6;j<=6;j++)for(let k=-6;k<=6;k++){
   const a=new T.Vector3(.075*i,.075*j,.075*k);
   const basis=([0,1,2] as const).map(index=>{
    const b=new T.Vector3().setComponent(index,d);
    return p(a.clone().add(b)).sub(p(a.clone().sub(b))).divideScalar(d*2);
   });
   const det=basis[0].cross(basis[1]).dot(basis[2]);
   assert.ok(det>.13&&Number.isFinite(det));
  }
 }
 for(const across of [new T.Vector3(),new T.Vector3(0,0,.4),new T.Vector3(NaN,0,0)]){
  assert.ok(flex.begin(body,"frog-wall",at,{surface,across,sight}));
  flex.move(new T.Vector3(0,0,.22));
  const m=p(new T.Vector3(.16,0,0));assert.equal(m.x,.16);assert.ok(m.z>.1);
  flex.clear();
 }
});

test("mounted overlapping skin follows the shared fold without detaching its grain",()=>{
 const fixture=strip(),deck=fixture.deck;
 const wall=fixture.surfaces[0];
 wall.material.userData.nativeGrain=true;
 const skin={...wall,id:"frog-skin",geometry:wall.geometry.clone()};
 const liver=fixture.surfaces[2];
 const body=new Fragment(deck,9,[wall,skin,liver],[],1);
 const [a,b,c]=body.group.children as T.Mesh<T.BufferGeometry>[];
 const mark=new T.Vector3(1/6,0,0);
 const flex=new TissueFlex();
 assert.ok(flex.begin(body,"frog-wall",new T.Vector3(),{
  surface:a,across:new T.Vector3(.18,.02,0),sight:new T.Vector3(0,0,1)
 }));
 const at=12*25+13;
 flex.move(new T.Vector3(-.18,.125,.22));
 assert.deepEqual(a.geometry.attributes.position.array,b.geometry.attributes.position.array);
 assert.equal(c.geometry,liver.geometry);
 assert.notDeepEqual(flex.adjust(body,"frog-skin",mark),mark);
 assert.deepEqual(flex.adjust(body,"frog-skin",mark),flex.adjust(body,"frog-wall",mark));
 assert.equal(flex.adjust(body,"frog-liver",mark),mark);
 for(const mesh of [a,b]){
  const rest=mesh.geometry.attributes.benchRest;
  assert.equal(rest.getW(at),-1);
  assert.equal(rest.getX(at),wall.geometry.attributes.position.getX(at));
  assert.notEqual(mesh.geometry.attributes.position.getX(at),rest.getX(at));
 }
 flex.clear();
 assert.equal(a.geometry,wall.geometry);assert.equal(b.geometry,skin.geometry);
 assert.ok(!wall.geometry.attributes.benchRest&&!skin.geometry.attributes.benchRest);
 assert.ok(flex.begin(body,"frog-skin",new T.Vector3()));
 flex.move(new T.Vector3(.1,.2,.15));
 assert.deepEqual(a.geometry.attributes.position.array,b.geometry.attributes.position.array);
 flex.clear();
 b.visible=false;
 assert.equal(flex.begin(body,"frog-skin",new T.Vector3()),false);
 assert.ok(flex.begin(body,"frog-wall",new T.Vector3()));
 flex.move(new T.Vector3(0,.21,.13));
 assert.equal(b.geometry,skin.geometry);assert.equal(flex.adjust(body,"frog-skin",mark),mark);
 flex.clear();
});
