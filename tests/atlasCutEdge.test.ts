import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import * as T from "three";
import {Catalog,type IndexData} from "../app/atlas/catalog";
import {modelBuffers} from "../app/atlas/bundles";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import {cutEdge} from "../app/atlas/porcine/cutEdge";
import {incision} from "../app/atlas/porcine/incision";
import type {Surface} from "../app/atlas/porcine/serialSection";
import {splitWindow,type WindowCell} from "../app/atlas/porcine/volumeWindow";

const V=T.Vector3;
const db=new Catalog(JSON.parse(readFileSync("public/assets/atlas/study/index.json","utf8")) as IndexData);
function destroy(extra:Surface[]){
 for(const s of extra){s.geometry.dispose();s.material.dispose()}
}
function verify(extra:Surface[],h:number){
 assert.ok(extra.length);
 const a=new V(),b=new V(),c=new V(),u=new V(),v=new V(),o=new V();
 for(const s of extra){
  const g=s.geometry,idx=g.index!,{position:p,normal,color}=g.attributes;
  assert.ok(idx&&idx.count>40&&!s.primary&&!s.face);
  assert.ok((s.material as T.MeshPhysicalMaterial).clearcoat>0);
  const chart=g.getAttribute("rimFrame");
  assert.ok(chart&&chart.itemSize===4);
  let tips=0,crest=0,under=0;
  for(let i=0;i<p.count;i++){
   const depth=chart.getY(i),width=chart.getW(i);
   assert.ok(depth>=0&&depth<=1&&width>=0&&width<=1.00001);
   if(!width)tips++;
   if(width&&depth>.36&&depth<.76)crest++;
   if(depth>.91)under++;
  }
  assert.ok(tips>=2&&tips%2===0&&crest&&under);
  const shader={vertexShader:"#include <begin_vertex>",fragmentShader:
   "#include <color_fragment>\n#include <normal_fragment_maps>\n#include <lights_physical_fragment>"};
  s.material.onBeforeCompile(shader as never,{} as T.WebGLRenderer);
  assert.match(shader.vertexShader,/vRimFrame=rimFrame/);
  assert.match(shader.fragmentShader,/material\.clearcoatRoughness/);
  assert.match(shader.fragmentShader,/rimFilter\(layRim\)/);
  for(const attr of [p,normal,color,chart]){
   assert.equal(attr.count,p.count);
   assert.ok(attr.array.every(Number.isFinite));
  }
  const edges=new Map<number,number>();
  let volume=0;
  o.fromBufferAttribute(p,0);
  for(let i=0;i<idx.count;i+=3){
   for(let j=0;j<3;j++){
    const x=idx.getX(i+j),y=idx.getX(i+(j+1)%3);
    assert.ok(x!==y&&!edges.has(x*p.count+y),"duplicate directed edge");
    edges.set(x*p.count+y,y*p.count+x);
   }
   a.fromBufferAttribute(p,idx.getX(i));b.fromBufferAttribute(p,idx.getX(i+1));c.fromBufferAttribute(p,idx.getX(i+2));
   u.subVectors(b,a).cross(v.subVectors(c,a));
   assert.ok(u.lengthSq()>(h*.00005)**4,"degenerate lip");
   volume+=u.dot(a.sub(o))/6;
  }
  for(const other of edges.values())assert.ok(edges.has(other),"open lip");
  assert.ok(volume>0);
 }
}

test("a real mounted wall keeps a clear gap, the same source attributes and no new editable surface",async()=>{
 const deck=new SpecimenDeck("frog",db),saved=modelBuffers.read,trash:Surface[]=[];
 const display:Surface[]=[];
 modelBuffers.read=async url=>{
  const asset=url.split("?")[0];
  assert.match(asset,/^\/assets\/atlas\/study\/models\/frog-[\w-]+\.glb$/);
  return new Uint8Array(readFileSync("public"+asset)).buffer;
 };
 try{
  const original=await deck.load(true);
  const wall=original.surfaces.filter(s=>s.id==="frog-wall");
  const plan=incision([new V(0,-28,16),new V(0,-6,20.25),new V(0,16,16)],new V(0,-6,180),()=>4.45,28,17)!;
  const a=await deck.sample(wall,[],[],plan.cell,true,()=>{},new AbortController().signal);
  assert.ok(a);trash.push(...a.remainder,...a.sample);
  const src=a.remainder.find(s=>s.primary)!,attrs=src.geometry.attributes;
  const before=src.geometry.clone(),mat=src.material;
  for(const compact of [true,false]){
   const lip=cutEdge(a.remainder,[plan.cell],compact);
   display.push(...lip);verify(lip,plan.half);
   const shuffled=cutEdge(a.remainder,[[...plan.cell].reverse()],compact);
   display.push(...shuffled);verify(shuffled,plan.half);
   assert.equal(shuffled[0].geometry.index!.count,lip[0].geometry.index!.count);
   for(const s of lip){
    assert.equal(s.id,"frog-wall");assert.notEqual(s.material,mat);
    assert.notEqual(s.geometry,src.geometry);
    const pos=s.geometry.attributes.position,p=new V();
    for(let i=0;i<pos.count;i++){
     p.fromBufferAttribute(pos,i);
     assert.ok(Math.min(...plan.cell.map(f=>f.distanceToPoint(p)))<plan.half*.28);
    }
    const ray=new T.Raycaster(new V(0,-6,120),new V(0,0,-1));
    assert.equal(ray.intersectObject(new T.Mesh(s.geometry,s.material)).length,0);
   }
  }
  assert.equal(src.material,mat);
  for(const k of ["position","color","normal","atlasWild"])assert.deepEqual(attrs[k].array,before.attributes[k].array);
  assert.deepEqual(src.geometry.index!.array,before.index!.array);
  before.dispose();
  assert.deepEqual(cutEdge(wall,[plan.cell],false),[]);
  assert.deepEqual(cutEdge(a.sample,[plan.cell],false),[]);
  const plane=new T.Plane(new V(.32,1,-.19).normalize(),9.3);
  const next=await deck.divide(a.remainder,[],plane,true,[plan.cell]);
  assert.ok(next);
  trash.push(...next.positive,...next.negative);
  for(const group of [next.positive,next.negative]){
   const limit=group===next.positive?plane:plane.clone().negate();
   const lip=cutEdge(group,[plan.cell],true,[limit]);
   display.push(...lip);verify(lip,plan.half);
   for(const s of lip){
    const pos=s.geometry.attributes.position,p=new V();
    for(let i=0;i<pos.count;i++)assert.ok(limit.distanceToPoint(p.fromBufferAttribute(pos,i))>=-1e-5);
   }
  }
 }finally{
  modelBuffers.read=saved;destroy(display);for(const s of trash)s.geometry.dispose();deck.dispose();
 }
});

test("an ocular opening follows only the exposed opaque shell",async()=>{
 const deck=new SpecimenDeck("pig-eye",db),trash:Surface[]=[];
 const display:Surface[]=[];
 try{
  const original=await deck.load(true);
  const hit=incision([new V(.9,-.37,.1),new V(1,0,.1),new V(.9,.37,.1)],new V(4,0,.1),()=>-1,18,16)!;
  const a=await deck.sample(original.surfaces,[],[],hit.cell,true,()=>{},new AbortController().signal);
  assert.ok(a);
  trash.push(...a.remainder,...a.sample);
  const lip=cutEdge(a.remainder,[hit.cell],true);
  display.push(...lip);verify(lip,hit.half);
  assert.ok(lip.every(s=>s.id==="sclera"));
  const flat=hit.cell.map(p=>new T.Plane(p.normal.clone().setX(0).normalize(),p.constant));
  flat[flat.length-1]=hit.cell.at(-1)!;
  assert.deepEqual(cutEdge(a.remainder,[flat],true),[]);
  const hard=a.remainder.map(s=>({...s,id:"humerus-l"}));
  assert.deepEqual(cutEdge(hard,[hit.cell],true),[]);
 }finally{
  destroy(display);for(const s of trash)s.geometry.dispose();deck.dispose();
 }
});

test("crossing slots feather out before reaching one another and ordinary windows stay plain",()=>{
 const g=new T.BoxGeometry(2,2,1,14,14,2),m=new T.MeshStandardMaterial(),caps=new T.MeshStandardMaterial();
 const surface:Surface={geometry:g,material:m,label:"wall",primary:true,id:"frog-wall"};
 const hole=(axis:T.Vector3)=>incision([axis.clone().multiplyScalar(-.74).setZ(.5),axis.clone().multiplyScalar(.74).setZ(.5)],
   new V(0,0,3),()=>-.5,24,17)!;
 const a=hole(new V(1,0,0)),b=hole(new V(.36,1,0));
 const trash:Surface[]=[surface];
 function cut(s:Surface[],holes:WindowCell[],cell:WindowCell){
  const faces=cell.map(plane=>{
   const mesh=new T.PlaneGeometry(8,8,4,4);
   mesh.applyQuaternion(new T.Quaternion().setFromUnitVectors(new V(0,0,1),plane.normal));
   const p=plane.normal.clone().multiplyScalar(-plane.constant);
   mesh.translate(p.x,p.y,p.z);
   const part={...surface,material:caps,geometry:mesh,primary:false,face:true};
   trash.push(part);
   return {positive:[part],negative:[part]};
  });
  const split=splitWindow(s,[],holes,cell,faces);
  assert.ok(split);trash.push(...split.sample,...split.remainder);
  return split.remainder;
 }
 const first=cut([surface],[],a.cell),second=cut(first,[a.cell],b.cell);
 const both=cutEdge(second,[a.cell,b.cell],false);
 verify(both,a.half);
 let visibleA=0,visibleB=0;
 for(const s of both){
  const p=new V(),pos=s.geometry.attributes.position;
  for(let i=0;i<pos.count;i++){
   p.fromBufferAttribute(pos,i);
   const da=Math.min(...a.cell.map(f=>f.distanceToPoint(p))),db=Math.min(...b.cell.map(f=>f.distanceToPoint(p)));
   if(da>0)visibleA++;
   if(db>0)visibleB++;
   assert.ok(Math.min(da,db)<1e-6,"bridged a previous opening");
  }
 }
 assert.ok(visibleA>30&&visibleB>30);
 const plain=[new T.Plane(new V(1,0,0),.22),new T.Plane(new V(-1,0,0),.22),
  new T.Plane(new V(0,1,0),.4),new T.Plane(new V(0,-1,0),.4),new T.Plane(new V(0,0,1),-.34)];
 assert.deepEqual(cutEdge(cut([surface],[],plain),[plain],false),[]);
 destroy(both);for(const s of trash)s.geometry.dispose();m.dispose();caps.dispose();
});
