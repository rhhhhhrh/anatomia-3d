import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {Catalog,type IndexData} from "../app/atlas/catalog";
import {extent} from "../app/atlas/sectionPose";
import {modelBuffers} from "../app/atlas/bundles";
import {specimenShape} from "../app/atlas/porcine/carpPosture";
import {carpTissue,carpCourse,filletTint} from "../app/atlas/porcine/carpMuscle";
import {incision} from "../app/atlas/porcine/incision";
import {CutReview,matchingCut} from "../app/atlas/porcine/CutReview";
import {HeldView} from "../app/atlas/porcine/HeldView";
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
 const hold=new HeldView(true),eye=original.body.deck.eye!;
 const retina=eye.base.find(s=>s.id==="retina")!.material as T.MeshStandardMaterial;
 const dark=retina.color.clone();
 const anchors=[true,false].map(fixed=>{
  hold.setProportion(fixed);hold.place(original);
  return {fixed,pivot:original.body.point(new V()),rim:original.body.point(new V(1,0,0)),lens:hold.camera(1.6)};
 });
 const anchored=()=>{
  assert.ok(retina.color.equals(dark));
  for(const {fixed,pivot,rim,lens} of anchors){
   hold.setProportion(fixed);hold.place(tray.current);
   assert.ok(tray.current.body.point(new V()).distanceTo(pivot)<1e-8);
   assert.ok(tray.current.body.point(new V(1,0,0)).distanceTo(rim)<1e-8);
   assert.ok(hold.camera(1.6).position.distanceTo(lens.position)<1e-8);
  }
 };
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
 anchored();
 tray.undo();assert.equal(tray.state,before);anchored();
 tray.redo();assert.equal(tray.current,changed);anchored();
 assert.ok(await tray.cut(new T.Plane(new V(1,0,0),-.05),true));
 assert.equal(tray.state.items.length,2);
 assert.ok(retina.color.r>dark.r);
 tray.undo();anchored();tray.redo();
 assert.ok(retina.color.r>dark.r);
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

test("carp fillet reference is decoded once and the deeper wall is lighter off the superficial band",()=>{
 const light=filletTint(),c=new T.Color(),y=carpCourse(0);
 assert.equal(light.getHexString(),"8f717c");
 assert.equal(carpTissue(0,y,30,c),c);
 assert.ok(c.g<.6*light.g&&c.r>c.g*2);
 assert.ok(carpTissue(0,y,8,c).g>.86*light.g);
 assert.ok(carpTissue(0,y-20,30,c).g>.8*light.g);
 assert.equal(filletTint().getHexString(),"8f717c");
});

for(const folded of [false,true])test("carp flank has an actual return wall and the incision clips scale, muscle and no neighbouring part · "+(folded?"folded":"spread"),async t=>{
 t.mock.method(modelBuffers,"read",localBundle);
 const tray=new Tray(),other=new Tray(),reference=new Tray();
 t.after(()=>{tray.dispose();other.dispose();reference.dispose()});
 // Revision 2 is the source wall before fitting the photographed posture.
 // Check its authored gauge in those coordinates. Transport both sides
 // independently, since a bend does not preserve the world Z component.
 assert.ok(await reference.add(new SpecimenDeck("fish",db,false,2),true));
 const rest=reference.current.body.surfaces.find(s=>s.id==="fish-wall")!.geometry.attributes.position;
 const sample=new T.BufferGeometry().setAttribute("position",rest.clone());
 t.after(()=>sample.dispose());
 specimenShape(folded)(sample);
 const fitted=sample.attributes.position;
 assert.ok(await tray.add(new SpecimenDeck("fish",db,false,3,folded),true));
 const body=tray.current.body,id="fish-wall",source=body.surfaces.find(s=>s.id===id)!;
 const {position:p,flankTissue:flag}=source.geometry.attributes,layer=133*51;
 const untouched=body.surfaces.filter(s=>s.id!==id);
 let thick=0,reinforced=0,sourceThick=0;
 for(let i=0;i<layer;i++){
  const j=i+layer,z=rest.getZ(i)-rest.getZ(j);
  assert.ok(z>=1.579&&z<20);
  const posed=fitted.getZ(i)-fitted.getZ(j),actual=p.getZ(i)-p.getZ(j);
  // Bound compression independently of the pose function. Seam seating
  // moves both Z values together. Reinforcing the belly can only add depth.
  assert.ok(posed>=.85*z&&posed<20);
  assert.ok(actual>=posed-1e-5&&actual<20);
  for(const k of [i,j]){
   assert.equal(p.getX(k),fitted.getX(k));
   assert.equal(p.getY(k),fitted.getY(k));
  }
  if(z>6)sourceThick++;
  if(actual>6)thick++;
  if(actual>posed+.02)reinforced++;
  assert.equal(flag.getX(i),0);assert.equal(flag.getX(i+layer),1);
 }
 assert.ok(thick>600&&sourceThick>600);
 assert.ok(reinforced>1500);
 for(let i=2*layer;i<p.count;i++)assert.equal(flag.getX(i),0);
 const at=(fragment:Fragment,x:number)=>{
  const ray=new T.Raycaster(new V(x,31,500),new V(0,0,-1));
  const meshes=fragment.surfaces.map(s=>{
   const m=new T.Mesh(s.geometry,s.material);m.name=s.id!;m.userData.face=s.face;
   return m;
  });
  return ray.intersectObjects(meshes,false);
 };
 const samples=[-67,-56,-45,-34,-23].map(x=>{
  const hits=at(body,x);
  assert.equal(hits[0].object.name,id);
  return hits[0].point;
 });
 const notch=incision(samples,new V(-45,31,500),n=>extent(source.geometry,n).min,28,24)!;
 assert.ok(notch);
 assert.equal(await tray.incise(notch.cell,true,undefined,signal(),id),"ok");
 const open=tray.current.body;
 for(const stable of untouched)assert.ok(open.surfaces.includes(stable));
 const edge=open.group.getObjectByName("incision-edge") as T.Mesh;
 assert.ok(edge);assert.equal(edge.userData.surface.id,id);
 assert.ok(!open.surfaces.includes(edge.userData.surface));
 assert.equal(new T.Raycaster(new V(-45,31,500),new V(0,0,-1)).intersectObject(edge).length,0);
 const rim=edge.geometry.getAttribute("position");
 assert.ok(rim.count>120&&rim.array.every(Number.isFinite));
 assert.equal(edge.geometry.getAttribute("rimFrame").count,rim.count);
 const cut=open.surfaces.filter(s=>s.face&&s.id===id);
 assert.ok(cut.length>=3);
 assert.ok(cut.every(s=>s.geometry.attributes.flankTissue?.count===s.geometry.attributes.position.count));
 const center=at(open,-45)[0];
 assert.equal(center.object.name,id);assert.ok(center.object.userData.face);
 assert.ok(center.point.z<samples[2].z-1);
 assert.ok(at(open,-80)[0].point.equals(at(body,-80)[0].point));
 const file=JSON.parse(JSON.stringify(describe(tray.state,"flank")));
 assert.ok(validFile(file));await rebuild(other,db,file,"cpu",signal(),()=>{});
 assert.ok(at(other.current.body,-45)[0].point.distanceTo(center.point)<1e-4);
 const rebuilt=other.current.body.group.getObjectByName("incision-edge") as T.Mesh;
 assert.ok(rebuilt);
 assert.deepEqual(rebuilt.geometry.getAttribute("position").array,rim.array);
 const otherFaces=other.current.body.surfaces.filter(s=>s.face&&s.id===id);
 assert.equal(otherFaces.length,cut.length);
 for(const [i,s] of cut.entries()){
  const color=s.geometry.getAttribute("color");
  assert.equal(color.count,s.geometry.attributes.position.count);
  assert.ok(color.array.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
  assert.deepEqual(otherFaces[i].geometry.getAttribute("color").array,color.array);
 }
 tray.undo();assert.equal(tray.current.body,body);
 tray.redo();assert.equal(tray.current.body,open);
});

// Native planes of the synthetic oblique test on the assembled carp.
// One wall passes extremely close to a vertex. Pre-triangulating that
// contour before joining overlapping scales used to reject the opening.
test("the mounted carp lateral line follows an oblique opening and retains its isolated form",async t=>{
 t.mock.method(modelBuffers,"read",localBundle);
 const tray=new Tray();t.after(()=>tray.dispose());
 assert.ok(await tray.add(new SpecimenDeck("fish",db),true));
 const original=tray.current.body;
 const source=original.surfaces.find(s=>s.id==="fish-lateral")!;
 const cell=[
  [0.024619271796299136,-0.9351391373407437,-0.35342422847030364,13.935277428684241],
  [-0.31346259492410283,-0.810018591340375,-0.49559164971415964,32.120111195601574],
  [0.1687559097266795,-0.913981552214831,-0.36899751373591744,12.438988106373357],
  [0.4198126983043575,-0.7023822910910011,-0.5748185935616301,24.50794535542092],
  [-0.0862393207821884,0.64137680304652,0.7623638082076378,-3.3639414064689492],
  [-0.4198126983043575,0.7023822910910011,0.5748185935616301,15.524431341433871],
  [0.057897317148191955,0.6625343881724327,0.7467905229420241,-4.860230728779837],
  [0.31346259492410283,0.810018591340375,0.49559164971415964,7.912265501253212],
  [0.16990833814399656,-0.5613152518035706,0.8099730518491585,4.447364063232019]
 ].map(([x,y,z,k])=>new T.Plane(new V(x,y,z),k));
 assert.equal(await tray.incise(cell,true,undefined,signal(),"fish-wall"),"ok");
 const open=tray.current.body;
 const line=open.group.children.find(s=>s.userData.surface.id===source.id) as T.Mesh;
 assert.ok(line?.visible);
 assert.ok(open.surfaces.includes(source));
 const cut=line.geometry;
 assert.notEqual(cut,source.geometry);
 assert.equal(line.userData.surface.geometry,cut);
 const inside=(g:T.BufferGeometry)=>{
  const q=new V(),p=g.attributes.position;
  for(let i=0;i<p.count;i++){
   q.fromBufferAttribute(p,i);
   if(cell.every(f=>f.distanceToPoint(q)>1e-4))return true;
  }
  return false;
 };
 assert.ok(inside(source.geometry)&&!inside(cut));
 open.displayLine(true);assert.equal(line.geometry,source.geometry);
 open.displayLine(false);assert.equal(line.geometry,cut);
 tray.undo();assert.equal(tray.current.body,original);
 tray.redo();assert.equal(tray.current.body,open);
 // Pair a different cut while the assembly still has a flank slit.
 assert.ok(await tray.cut(new T.Plane(new V(1,0,0),60),true,undefined,"fish-bladder"));
 const items=tray.state.items,anchor=items.find(t=>t.body.parts.includes("fish-lateral"))!.body;
 const match=matchingCut(anchor,items,"fish-bladder");
 assert.ok(match);
 anchor.displayLine(true);
 const paired=new CutReview(match,items);
 const shown=paired.row.body.surfaces.find(s=>s.id===source.id);
 assert.ok(shown&&!inside(shown.geometry));
 paired.close();
 assert.equal(anchor.group.children.find(s=>s.userData.surface?.id===source.id)!.userData.surface,source);
 const solo=new CutReview(match,items,true);
 assert.ok(!solo.row.body.surfaces.some(s=>s.id===source.id));
 solo.close();
 let released=0;
 cut.addEventListener("dispose",()=>released++);
 tray.dispose();assert.equal(released,1);
});
