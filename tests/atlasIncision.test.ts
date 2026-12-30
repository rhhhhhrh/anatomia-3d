import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {Catalog,type IndexData} from "../app/atlas/catalog";
import {extent} from "../app/atlas/sectionPose";
import {modelBuffers} from "../app/atlas/bundles";
import {incision} from "../app/atlas/porcine/incision";
import {Tray,type Fragment} from "../app/atlas/porcine/Tray";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import {describe,validFile} from "../app/atlas/porcine/benchFiles";
import {rebuild} from "../app/atlas/porcine/rebuildBench";

const V=T.Vector3,db=new Catalog(JSON.parse(readFileSync("public/assets/atlas/study/index.json","utf8")) as IndexData);
const points=[new V(-.45,0,.81),new V(0,0,1),new V(.45,0,.81)],eye=new V(0,0,5);
const patch=()=>incision(points,eye,()=>-1,18,14)!;
const signal=()=>new AbortController().signal;

test("short gestures cut a finite tapered volume with a real floor, in either direction",()=>{
 const hit=patch();
 assert.ok(hit);
 const flipped=incision(points.slice().reverse(),eye,()=>-1,18,14)!;
 assert.equal(hit.cell.length,9);
 const inside=(p:T.Vector3)=>hit.cell.every(f=>f.distanceToPoint(p)>=-1e-7);
 const here=(x:number,y:number,z:number)=>inside(hit.top.clone().add(new V(x,y,z)));
 for(const f of hit.cell){
  assert.ok(Math.abs(f.normal.length()-1)<1e-8);
  assert.ok(flipped.cell.some(g=>f.normal.distanceTo(g.normal)<1e-6&&Math.abs(f.constant-g.constant)<1e-6));
 }
 assert.ok(here(0,0,0)&&here(.33,0,0)&&here(0,.9*hit.half,0));
 assert.ok(!here(.5,0,0)&&!here(0,.9*hit.half,-.32)&&!here(.42,.8*hit.half,0));
 assert.ok(here(0,0,-.35)&&!here(0,0,-.37)&&!here(0,.1,0));
 const other=new T.Quaternion().setFromAxisAngle(new V(1,1,.4).normalize(),.84);
 const origin=new V(18,-4,.3);
 const map=(p:T.Vector3)=>p.clone().applyQuaternion(other).add(origin);
 const turned=incision(points.map(map),map(eye),axis=>axis.dot(origin)-1,18,14)!;
 for(const p of [new V(.01,.02,.807),new V(0,0,.58),new V(.16,.115,1)]){
  assert.equal(inside(p),turned.cell.every(f=>f.distanceToPoint(map(p))>=-1e-7));
 }
 assert.equal(incision([eye,eye],eye,()=>-1,12,9),undefined);
 assert.equal(incision(points,eye,()=>Infinity,12,9),undefined);
 assert.equal(incision(points,new V(4,0,.81),()=>-1,12,9),undefined);
 assert.equal(incision(points,eye,()=>-1,NaN,9),undefined);
});

test("ocular notches disclose the inner surface without creating a loose piece and survive a recut and reload",async t=>{
 const tray=new Tray(),other=new Tray();t.after(()=>{tray.dispose();other.dispose()});
 assert.ok(await tray.add(new SpecimenDeck("pig-eye",db),true));
 const original=tray.current,uid=original.body.uid;
 const point=new V(.1,0,.94),cell=patch().cell;
 tray.mark(point,"protected");
 const saved=tray.state;
 assert.equal(await tray.incise(cell,true),"mark");
 assert.equal(tray.state,saved);
 tray.undo();
 tray.mark(new V(.52,.54,.367),"fixed");
 const before=tray.state;
 assert.equal(await tray.incise(cell,true),"ok");
 assert.equal(tray.state.items.length,1);
 const changed=tray.current;
 assert.equal(changed.body.uid,uid);
 assert.equal(changed.body.holes.length,1);
 assert.equal(changed.body.constraints.length,0);
 assert.ok(changed.attitude.equals(original.attitude));
 assert.equal(tray.state.marks[0].caption,"fixed");
 assert.ok(changed.body.surfaces.some(s=>s.face&&s.wallInward));
 assert.equal(tray.cuts,1);
 tray.undo();assert.equal(tray.state,before);
 tray.redo();assert.equal(tray.current,changed);
 assert.ok(await tray.cut(new T.Plane(new V(1,0,0),-.05),true));
 assert.equal(tray.state.items.length,2);
 const file=JSON.parse(JSON.stringify(describe(tray.state,"incision")));
 assert.equal(file.sources[0].root.positive,null);
 assert.ok(validFile(file));
 await rebuild(other,db,file,"cpu",signal(),()=>{});
 assert.equal(other.cuts,2);
 assert.equal(other.state.items.length,2);
 for(const {body} of other.state.items){
  assert.equal(body.holes.length,1);
  for(const s of body.surfaces){
   const pos=s.geometry.attributes.position,q=new V();
   for(let i=0;i<pos.count;i+=19){
    q.fromBufferAttribute(pos,i);
    assert.ok(!cell.every(f=>f.distanceToPoint(q)>1e-4));
   }
  }
 }
});

test("cancelled notch keeps the geometry, membership and operation stack unchanged",async t=>{
 const tray=new Tray();t.after(()=>tray.dispose());
 assert.ok(await tray.add(new SpecimenDeck("pig-eye",db),true));
 const before=tray.state,abort=new AbortController();
 await assert.rejects(tray.incise(patch().cell,true,i=>{if(i===2)abort.abort()},abort.signal));
 assert.equal(tray.state,before);assert.equal(tray.cuts,0);
 assert.equal(tray.canUndo,false);
});

async function localBundle(url:string,pkg:{size:number},signal:AbortSignal){
 signal.throwIfAborted();
 const path=url.split("?")[0];
 assert.match(path,/^\/assets\/atlas\/study\/models\/[\w-]+\.glb$/);
 const bytes=readFileSync("public"+path);
 assert.equal(bytes.byteLength,pkg.size);
 return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer;
}

test("a mounted slit only removes tissue from the first contacted member and retains a neighbouring tag",async t=>{
 t.mock.method(modelBuffers,"read",localBundle);
 const tray=new Tray(),other=new Tray();t.after(()=>{tray.dispose();other.dispose()});
 assert.ok(await tray.add(new SpecimenDeck("frog",db),true));
 const original=tray.current,body=original.body,id="frog-wall";
 const surface=body.surfaces.find(s=>s.id===id&&s.primary)!;
 assert.ok(surface);assert.ok(body.parts.includes("frog-liver"));
 const mesh=new T.Mesh(surface.geometry,surface.material);
 const g=surface.geometry;
 g.computeBoundingBox();
 const orientation=original.attitude.clone().invert();
 const toward=new V(0,0,1).applyQuaternion(orientation),up=new V(0,1,0).applyQuaternion(orientation);
 const center=g.boundingBox!.getCenter(new V());
 const span=g.boundingBox!.getSize(new V()).length();
 const camera=center.clone().addScaledVector(toward,span*2);
 const contacts=[-.10,-.05,0,.05,.1].map(scale=>{
  const pos=camera.clone().addScaledVector(up,span*scale);
  const hit=new T.Raycaster(pos,toward.clone().negate()).intersectObject(mesh)[0];
  assert.ok(hit,"source mesh contact "+scale);return hit.point;
 });
 const opening=incision(contacts,camera,n=>extent(g,n).min,100,24);
 assert.ok(opening);
 const tag=opening.top.clone().addScaledVector(opening.normal,-opening.depth*.1);
 tray.mark(tag,"protected",id);
 const protectedState=tray.state;
 assert.equal(await tray.incise(opening.cell,true,undefined,signal(),id),"mark");
 assert.equal(tray.state,protectedState);
 tray.undo();
 tray.mark(tag.clone(),"unchanged","frog-liver");
 const before=tray.state;
 assert.equal(await tray.incise(opening.cell,true,undefined,signal(),id),"ok");
 const changed=tray.current.body;
 assert.equal(changed.uid,body.uid);assert.equal(tray.state.items.length,1);
 assert.deepEqual(changed.parts,body.parts);
 const untouched=body.surfaces.filter(s=>s.id!==id);
 assert.ok(untouched.length>1);
 for(const s of untouched)assert.ok(changed.surfaces.includes(s),s.id);
 const edges=changed.group.children.filter(c=>c.name==="incision-edge") as T.Mesh<T.BufferGeometry,T.Material>[];
 assert.ok(edges.length);
 let released=0;
 for(const edge of edges){
  assert.equal(edge.userData.surface.id,id);assert.ok(!changed.surfaces.includes(edge.userData.surface));
  edge.geometry.addEventListener("dispose",()=>{released++});
  edge.material.addEventListener("dispose",()=>{released++});
  assert.equal(new T.Raycaster(camera,toward.clone().negate()).intersectObject(edge).length,0);
 }
 assert.equal(changed.records.size,1);assert.equal(changed.records.get(id)?.holes.length,1);
 assert.ok(changed.surfaces.some(s=>s.id===id&&s.face&&s.wallInward));
 assert.equal(tray.state.marks[0].part,"frog-liver");
 assert.ok(tray.state.marks[0].local.equals(tag));
 const file=JSON.parse(JSON.stringify(describe(tray.state,"frog")));
 assert.ok(validFile(file));await rebuild(other,db,file,"cpu",signal(),()=>{});
 assert.equal(other.current.body.records.get(id)?.holes.length,1);
 assert.equal(other.state.marks[0].part,"frog-liver");assert.ok(other.state.marks[0].local.distanceTo(tag)<1e-6);
 tray.undo();assert.equal(tray.state,before);
 tray.redo();assert.equal(tray.current.body,changed);
 assert.equal(released,0);
 assert.deepEqual(changed.group.children.filter(c=>c.name==="incision-edge"),edges);
 tray.dispose();assert.equal(released,edges.length*2);
});

for(const [id,inside] of [
 ["heart",["ventricle-l","ventricle-r"]],
 ["kidney-l",["ureter-l"]],
 ["lung-r-upper",["bronchi-r"]]
] as const)test("a first recess retains the real internal surfaces of "+id,async t=>{
 t.mock.method(modelBuffers,"read",localBundle);
 const mockFrame=typeof globalThis.cancelAnimationFrame==="undefined";
 if(mockFrame)globalThis.cancelAnimationFrame=()=>{};
 const tray=new Tray(),deck=new SpecimenDeck(id,db);
 t.after(()=>{
  try{tray.dispose()}finally{if(mockFrame)Reflect.deleteProperty(globalThis,"cancelAnimationFrame")}
 });
 assert.ok(await tray.add(deck,true));
 const body=tray.current.body,g=body.surfaces.find(s=>s.primary)!.geometry;
 g.computeBoundingBox();
 const span=g.boundingBox!.getSize(new V()).length();
 const centre=id==="heart"?new V(37.27,1200.23,171.44):g.boundingBox!.getCenter(new V());
 const camera=id==="heart"?new V(69.71,1129.35,315.74):centre.clone().add(new V(0,0,span*1.5));
 const right=new V().crossVectors(new V(0,1,0),camera.clone().sub(centre)).normalize();
 function hits(fragment:Fragment,pos:T.Vector3){
  const ray=new T.Raycaster(camera,pos.clone().sub(camera).normalize());
  const meshes=fragment.surfaces.map(s=>{
   const mesh=new T.Mesh(s.geometry,s.material);mesh.name=s.id??"";mesh.userData.face=s.face;
   return mesh;
  });
  return ray.intersectObjects(meshes,false);
 }
 const points=[-1,-.5,0,.5,1].map(v=>hits(body,centre.clone().addScaledVector(right,span*.097*v))[0].point);
 const src=hits(body,centre);
 assert.equal(src[0].object.name,id);
 assert.ok(!body.surfaces.some(s=>s.material.userData.lining));
 const notch=incision(points,camera,n=>extent(g,n).min,58,18)!;
 assert.ok(notch);
 assert.equal(await tray.incise(notch.cell,true),"ok");
 const result=tray.current.body;
 const inner=result.surfaces.filter(s=>s.material.userData.lining);
 assert.deepEqual([...new Set(inner.map(s=>s.id))].sort(),[...inside].sort());
 for(const s of inner){
  const p=s.geometry.attributes.position,q=new V();
  assert.ok(p.count>3&&!s.face&&!s.primary);
  for(let i=0;i<p.count;i+=3){
   q.fromBufferAttribute(p,i);
   assert.ok(!notch.cell.every(f=>f.distanceToPoint(q)>2e-4));
  }
 }
 if(id==="heart"){
  const ray=hits(result,centre);
  assert.equal(ray[0].object.name,"ventricle-l");
  assert.ok(ray[0].distance>src[0].distance&&ray[0].distance<src.at(-1)!.distance);
 }
 tray.undo();assert.equal(tray.current.body,body);
 tray.redo();assert.equal(tray.current.body,result);
});
