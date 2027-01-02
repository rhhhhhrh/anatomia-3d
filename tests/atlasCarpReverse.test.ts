import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import * as T from "three";
import {Catalog,type IndexData} from "../app/atlas/catalog";
import {modelBuffers} from "../app/atlas/bundles";
import {extent} from "../app/atlas/sectionPose";
import {closedSurface} from "../app/atlas/sectionGeometry";
import {Tray} from "../app/atlas/porcine/Tray";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import {SlitStretch,latestIncision} from "../app/atlas/porcine/SlitStretch";
import {incision} from "../app/atlas/porcine/incision";
import {curvedPath} from "../app/atlas/porcine/curvedPath";
import {assemblyFor,opening,oppositeAccess,canSection} from "../app/atlas/porcine/assemblyCatalog";
import {loadAssembly} from "../app/atlas/porcine/assemblyModel";
import {validFile,describe} from "../app/atlas/porcine/benchFiles";
import {packBench,unpackBench} from "../app/atlas/porcine/portableBench";
import {rebuild} from "../app/atlas/porcine/rebuildBench";
import {restVisibility,regionFor} from "../app/atlas/porcine/carpVisibility";
import {splitBackParts,fittedBackCover,carpBodySpec} from "../app/atlas/porcine/carpBilateral";
import {fittedGut} from "../app/atlas/porcine/carpGut";
import {fittedTrunk} from "../app/atlas/porcine/carpTrunk";

const V=T.Vector3;
const signal=()=>new AbortController().signal;
async function localBundle(url:string,pkg:{size:number},signal:AbortSignal){
 signal.throwIfAborted();
 const path=url.split("?")[0];
 assert.match(path,/^\/assets\/atlas\/study\/models\/[\w-]+\.glb$/);
 const bytes=readFileSync("public"+path);
 assert.equal(bytes.byteLength,pkg.size);
 return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer;
}
const db=new Catalog(JSON.parse(readFileSync("public/assets/atlas/study/index.json","utf8")) as IndexData);

function mark(g:T.BufferGeometry){
 const h=createHash("sha256");
 for(const name of ["index",...Object.keys(g.attributes).sort()]){
  const a=(name==="index"?g.index:g.getAttribute(name))?.array;
  h.update(name);
  if(a)h.update(new Uint8Array(a.buffer,a.byteOffset,a.byteLength));
 }
 return h.digest("hex");
}
function point(g:T.BufferGeometry,i:number){
 return new V().fromBufferAttribute(g.attributes.position,i);
}
function hit(g:T.BufferGeometry,x:number,y:number,side=1,torso=false){
 const ray=new T.Ray(new V(x,y,100*side),new V(0,0,-side));
 const p=g.attributes.position,I=g.index!;
 const a=new V(),b=new V(),c=new V(),q=new V();
 let closest:T.Vector3|undefined;
 for(let i=0;i<I.count;i+=3){
  if(torso&&(I.getX(i)>=20630||I.getX(i+1)>=20630||I.getX(i+2)>=20630))continue;
  a.fromBufferAttribute(p,I.getX(i));
  b.fromBufferAttribute(p,I.getX(i+1));
  c.fromBufferAttribute(p,I.getX(i+2));
  if(ray.intersectTriangle(a,b,c,false,q)&&(!closest||q.z*side>closest.z*side))closest=q.clone();
 }
 assert.ok(closest);
 return closest;
}
function path(g:T.BufferGeometry,side:number,curve:boolean){
 g.computeBoundingBox();
 const c=g.boundingBox!.getCenter(new V());
 const points=Array.from({length:13},(_,i)=>{
  const t=i/12;
  return hit(g,c.x+16*(t-.5),c.y+(curve?3*Math.sin(Math.PI*t):0),side);
 });
 return (curve?curvedPath:incision)(points,new V(c.x,c.y,230*side),n=>extent(g,n).min,28,6);
}
function snapshot(tray:Tray){
 const b=tray.current.body;
 return {
  parts:b.parts,
  marks:tray.state.marks.map(m=>[m.caption,m.part,m.local.toArray()]),
  surfaces:b.surfaces.map(s=>[s.id,!!s.face,mark(s.geometry)].join(":")).sort(),
 };
}

test("pre-bilateral trays cannot introduce a third pose or name a separate back plate",async t=>{
 t.mock.method(modelBuffers,"read",localBundle);
 const tray=new Tray();
 t.after(()=>tray.dispose());
 assert.ok(await tray.add(new SpecimenDeck("fish",db,false,3,true),true));
 const file=describe(tray.state,"收鳍");
 assert.equal(file.sources[0].parts!.length,31);
 for(const revision of [1,2,3] as const){
  const trial=structuredClone(file),source=trial.sources[0];
  source.carp=revision;assert.equal(canSection("fish-body",revision),false);
  if(revision<3)delete source.folded;
  assert.ok(validFile(trial));
  source.arched=true;assert.equal(validFile(trial),false);
  delete source.arched;
  source.parts![0]="fish-operculum-far";assert.equal(validFile(trial),false);
 }
});

test("three cuts and three marks survive moving the two cover plates and a portable round trip",async t=>{
 t.mock.method(modelBuffers,"read",localBundle);
 const tray=new Tray(),restored=new Tray(),deck=new SpecimenDeck("fish",db,false,4,"arched");
 t.after(()=>{tray.dispose();restored.dispose()});
 assert.ok(await tray.add(deck,true));
 const parts=tray.current.body.parts,selected=opening(deck.assembly!,parts)!;
 const rear="fish-operculum-far",line="fish-lateral-far",front="fish-operculum",wall="fish-wall";
 const get=(id:string)=>tray.current.body.surfaces.find(s=>s.id===id)!;
 const before=get(rear).geometry,canal=get(line).geometry,mid=get(wall).geometry;
 const near=get(front).geometry;
 assert.equal(parts.length,33);
 assert.ok(fittedBackCover(before));
 assert.ok(fittedGut(get("fish-intestine").geometry)&&fittedTrunk(get("fish-muscle").geometry));
 for(const {id,geometry} of tray.current.body.surfaces)assert.ok(closedSurface(geometry),id);
 tray.mark(point(before,521),"远盖",rear);
 tray.mark(point(canal,540),"远侧孔",line);
 tray.mark(point(mid,122*51+25),"尾根壁",wall);
 assert.ok(tray.detach(selected.ids,true));assert.equal(tray.current.body.parts.includes(front),false);
 assert.equal(get(rear).geometry,before);assert.equal(get(line).geometry,canal);
 const split=describe(tray.state,"弯尾");
 assert.ok(validFile(split));assert.ok(split.sources.length>1);
 for(const q of split.sources)assert.ok(q.folded&&q.arched&&q.carp===4);
 const inconsistent=structuredClone(split);
 delete inconsistent.sources[0].arched;
 assert.equal(validFile(inconsistent),false);
 assert.ok(tray.join());assert.ok(tray.detach([line]));assert.equal(tray.current.body.cuttable,false);
 assert.ok(tray.join());assert.ok(tray.detach([rear]));assert.equal(tray.current.body.cuttable,true);
 assert.ok(tray.join());assert.equal(tray.current.body.parts.length,33);
 const drop=describe(tray.state,"姿态");
 delete drop.sources[0].folded;assert.equal(validFile(drop),false);
 const curve=path(before,-1,true),straight=path(near,1,false);
 assert.ok(curve&&"cells" in curve&&straight&&"cell" in straight);
 assert.equal(await tray.incise(curve,true,()=>{},signal(),rear),"ok");
 assert.equal(get(front).geometry,near);assert.equal(get(line).geometry,canal);
 tray.undo();assert.equal(get(rear).geometry,before);tray.redo();
 assert.equal(await tray.incise(straight.cell,true,()=>{},signal(),front),"ok");
 const sample=Array.from({length:7},(_,i)=>hit(mid,71+6*i,6*Math.sin(Math.PI*i/6)));
 const bend=curvedPath(sample,new V(89,2,300),n=>extent(mid,n).min,26,9);
 assert.ok(bend);
 assert.equal(await tray.incise(bend,true,()=>{},signal(),wall),"ok");
 assert.equal(get(line).geometry,canal);
 assert.equal(tray.current.body.records.size,3);assert.equal(tray.cuts,3);
 assert.equal(tray.state.marks.length,3);
 const file=await unpackBench(new Blob([packBench(describe(tray.state,"弯尾"))]));
 assert.ok(validFile(file));
 await rebuild(restored,db,file,"cpu",signal(),()=>{});
 assert.equal(restored.cuts,3);
 assert.deepEqual(snapshot(restored),snapshot(tray));
});

test("each side clips its own sensory line and keeps a local, reversible opening",async t=>{
 t.mock.method(modelBuffers,"read",localBundle);
 const tray=new Tray(),reload=new Tray(),deck=new SpecimenDeck("fish",db,false,4,"arched");
 t.after(()=>{tray.dispose();reload.dispose()});
 assert.ok(await tray.add(deck,true));
 const source=(id:string)=>tray.current.body.surfaces.find(s=>s.id===id)!;
 const rear=source("fish-body"),front=source("fish-wall"),a=source("fish-lateral-far"),b=source("fish-lateral");
 const shallow=(g:T.BufferGeometry,side:number)=>{
  const points=Array.from({length:15},(_,i)=>hit(g,-38,-19+2.8*i,side));
  const cut=incision(points,new V(-38,0,240*side),n=>extent(g,n).min,9,7);
  assert.ok(cut);return cut.cell;
 };
 const mounted=(id:string)=>tray.current.body.mountedSurface(source(id))!;
 const flap=oppositeAccess(deck.assembly!,tray.current.body.parts);
 assert.deepEqual(flap?.ids,["fish-operculum-far","fish-lateral-far"]);
 assert.ok(tray.detach(flap!.ids,true));
 assert.equal(oppositeAccess(deck.assembly!,tray.current.body.parts),undefined);
 assert.ok(tray.join());
 assert.ok(carpBodySpec(rear.geometry));
 const copy=rear.geometry.clone();
 assert.equal(carpBodySpec(copy),undefined);copy.dispose();
 assert.equal(await tray.incise(shallow(rear.geometry,-1),true,()=>{},signal(),rear.id),"ok");
 assert.notEqual(mounted(a.id!),a);
 assert.equal(mounted(b.id!),b);
 assert.equal(source(front.id!),front);
 const body=tray.current.body;
 assert.ok(body.group.children.some(m=>m.name==="incision-edge"&&m.userData.surface.id===rear.id));
 const m=body.group.children.find(m=>m.userData.surface?.id===a.id) as T.Mesh;
 const clipped=mounted(a.id!).geometry;
 assert.equal(m.geometry,clipped);assert.notEqual(clipped,a.geometry);
 body.displayLine(true);assert.equal(m.geometry,a.geometry);assert.equal(mounted(a.id!).geometry,clipped);
 body.displayLine(false);assert.equal(m.geometry,clipped);
 const visible=tray.current.body.member(rear.id)!.surfaces;
 const faces=visible.filter(s=>s.face);
 assert.ok(faces.length&&faces.every(s=>s.geometry.attributes.flankTissue));
 assert.ok(faces.some(s=>s.geometry.attributes.flankTissue.array.some(v=>v>0)));
 const cut=latestIncision(body,rear.id,true);
 assert.ok(cut);
 const tool=new SlitStretch();
 assert.ok(tool.begin(body,cut,true));
 assert.equal(m.geometry,clipped);
 tool.move(.88);
 assert.ok(m.geometry!==clipped);
 const opened=mark(m.geometry);
 tool.move(.15);assert.notEqual(mark(m.geometry),opened);tool.move(.88);
 assert.equal(mark(m.geometry),opened);
 tool.clear();assert.equal(m.geometry,clipped);
 assert.equal(await tray.incise(shallow(front.geometry,1),true,()=>{},signal(),front.id),"ok");
 const check=(desk:Tray)=>{
  const part=desk.current.body;
  assert.equal(part.records.size,2);
  assert.equal(latestIncision(part),undefined);
  for(const line of ["fish-lateral-far","fish-lateral"]){
   const live=part.surfaces.find(s=>s.id===line)!;
   assert.notEqual(part.mountedSurface(live)?.geometry,live.geometry);
  }
  assert.ok(latestIncision(part,"fish-body"));
  assert.ok(latestIncision(part,"fish-wall"));
 };
 check(tray);
 tray.undo();assert.equal(tray.current.body,body);assert.equal(m.geometry,clipped);
 tray.redo();check(tray);
 assert.ok(tray.detach([a.id!],true));assert.ok(tray.join());check(tray);
 const file=await unpackBench(new Blob([packBench(describe(tray.state,"两侧切口"))]));
 assert.ok(validFile(file));await rebuild(reload,db,file,"cpu",signal(),()=>{});
 check(reload);assert.deepEqual(snapshot(reload),snapshot(tray));
 const p=rear.geometry.attributes.position;
 p.setZ(12,p.getZ(12)+.02);assert.equal(carpBodySpec(rear.geometry),undefined);
});

function area(g:T.BufferGeometry,source:string,i:number){
 const I=g.index!,p=g.attributes[source];
 const a=new V().fromBufferAttribute(p,I.getX(i)),b=new V().fromBufferAttribute(p,I.getX(i+1));
 const c=new V().fromBufferAttribute(p,I.getX(i+2));
 return b.sub(a).cross(c.sub(a));
}
function fingerprint(p:T.BufferAttribute|T.InterleavedBufferAttribute){
 const a=p.array;
 return createHash("sha256").update(new Uint8Array(a.buffer,a.byteOffset,a.byteLength)).digest("hex");
}

test("each mount carries the other side in rest space, including the lifted plate and the relaxed fin web",async t=>{
 t.mock.method(modelBuffers,"read",localBundle);
 const reverse=new Map<string,string>(),fold=new Map<string,string>();
 let reference="";
 for(const pose of ["arched",true,false] as const){
  const curved=pose==="arched",spread=!pose;
  const {surfaces}=await loadAssembly(assemblyFor("fish")!,db,signal(),
   m=>new T.MeshPhysicalMaterial({color:m.color,vertexColors:true,side:T.DoubleSide}),4,!!pose,curved,true);
  const depth=restVisibility(surfaces,spread,true,curved);
  try{
   const {width,height,data}=depth.image;
   assert.deepEqual([width,height],spread?[1300,1674]:[1024,1024]);
   const h=createHash("sha256");
   for(let j=height-512;j<height;j++)h.update(data.subarray(j*width*4,(j*width+1024)*4));
   if(curved)reference=h.digest("hex");
   else assert.equal(h.digest("hex"),reference);
   const regions=surfaces.filter(s=>s.id&&regionFor(s.id));
   assert.equal(regions.length,12);
   for(const {id,geometry:g} of regions){
    const {position,normal,carpMate,carpMateAxis}=g.attributes;
    assert.equal(carpMate.count,position.count);
    assert.equal(carpMateAxis.count,normal.count);
    assert.ok(carpMate.array.every(Number.isFinite)&&carpMateAxis.array.every(Number.isFinite));
    const current=fingerprint(position)+fingerprint(normal),mate=fingerprint(carpMate)+fingerprint(carpMateAxis);
    if(curved){
     reverse.set(id!,current);fold.set(id!,mate);
     if(["fish-tail","fish-dorsal","fish-anal","fish-pelvic","fish-pectoral"].includes(id!)){
      for(let i=0;i<g.index!.count;i+=3){
       const a=area(g,"position",i),b=area(g,"carpMate",i);
       const strain=a.lengthSq()/b.lengthSq();
       assert.ok(a.dot(b)>0&&strain>=.25&&strain<=4,id+" "+i/3+" "+Math.sqrt(strain));
      }
     }
    }else{
     assert.equal(mate,reverse.get(id!),id);
     if(!spread)assert.equal(current,fold.get(id!),id);
    }
   }
   const body=surfaces.find(s=>s.id==="fish-body")!.geometry;
   if(curved){
    // Every root in the first lattice row goes into the torso itself.
    // A scale floating over a gap cannot serve as its anchor.
    for(const [name,end] of [["fish-pectoral",836],["fish-pelvic",506]] as const){
     const fin=surfaces.find(s=>s.id===name)!.geometry;
     for(let i=0;i<end;i+=11){
      const p=point(fin,i),outer=hit(body,p.x,p.y,-1,true);
      assert.ok(p.z>=outer.z,name+" "+i+" "+(p.z-outer.z));
     }
    }
   }
   // Inspect the six outermost mid-shaft stations against the real
   // folded-back wall. Independent of the visual scale shells and film.
   const ribs=surfaces.find(s=>s.id==="fish-ribs")!.geometry;
   const rig=body.index!,skin=body.attributes.position;
   const ray=new T.Ray(new V(),new V(0,0,-1));
   const x=new V(),y=new V(),z=new V(),q=new V();
   let checked=0;
   for(let k=2;k<=10;k++){
    for(const row of [6,7,8,9,10,11]){
     const start=k*164+1+8*row;
     let tip=point(ribs,start);
     for(let j=1;j<8;j++){const p=point(ribs,start+j);if(p.z<tip.z)tip=p}
     ray.origin.set(tip.x,tip.y,0);
     let inner=-Infinity;
     for(let i=0;i<rig.count;i+=3){
      const a=rig.getX(i),b=rig.getX(i+1),c=rig.getX(i+2);
      if(Math.max(a,b,c)>=20630)continue;
      if(tip.x<Math.min(skin.getX(a),skin.getX(b),skin.getX(c))||tip.x>Math.max(skin.getX(a),skin.getX(b),skin.getX(c)))continue;
      x.fromBufferAttribute(skin,a);y.fromBufferAttribute(skin,b);z.fromBufferAttribute(skin,c);
      if(ray.intersectTriangle(x,y,z,true,q))inner=Math.max(inner,q.z);
     }
     if(!Number.isFinite(inner))continue;
     assert.ok(tip.z>inner,"rib "+k+" station "+row+" clearance "+(tip.z-inner));
     checked++;
    }
   }
   assert.ok(checked>=48,"interior test stations "+checked);
   const {carpMate}=body.attributes;
   assert.ok(splitBackParts(surfaces));
   assert.equal(splitBackParts(surfaces),false);
   const cover=surfaces.find(s=>s.id==="fish-operculum-far")!.geometry;
   assert.ok(fittedBackCover(cover));
   const a=cover.attributes.carpMate;
   for(let i=0;i<a.count;i++)assert.equal(new V().fromBufferAttribute(a,i).distanceTo(new V().fromBufferAttribute(carpMate,i+34502)),0);
   const p=cover.attributes.position;
   p.setZ(5,p.getZ(5)+.025);assert.equal(fittedBackCover(cover),false);
  }finally{
   depth.dispose();
   for(const s of surfaces){s.geometry.dispose();s.material.dispose()}
  }
 }
});
