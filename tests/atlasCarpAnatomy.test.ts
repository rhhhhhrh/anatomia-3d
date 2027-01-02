import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as T from "three";
import {Catalog,type IndexData} from "../app/atlas/catalog";
import {modelBuffers} from "../app/atlas/bundles";
import {extent} from "../app/atlas/sectionPose";
import {Tray,Fragment} from "../app/atlas/porcine/Tray";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import {curvedPath} from "../app/atlas/porcine/curvedPath";
import {fittedGut} from "../app/atlas/porcine/carpGut";
import {fittedTrunk} from "../app/atlas/porcine/carpTrunk";
import {fittedOperculum} from "../app/atlas/porcine/carpCover";
import {nativeFaces} from "../app/atlas/porcine/nativeSection";
import type {Surface} from "../app/atlas/porcine/serialSection";
import {closedSurface} from "../app/atlas/sectionGeometry";
import {validFile,describe} from "../app/atlas/porcine/benchFiles";
import {packBench,unpackBench} from "../app/atlas/porcine/portableBench";
import {rebuild} from "../app/atlas/porcine/rebuildBench";

const V=T.Vector3,id="fish-intestine";
async function localBundle(url:string,pkg:{size:number},signal:AbortSignal){
 signal.throwIfAborted();
 const path=url.split("?")[0];
 assert.match(path,/^\/assets\/atlas\/study\/models\/[\w-]+\.glb$/);
 const bytes=readFileSync("public"+path);
 assert.equal(bytes.byteLength,pkg.size);
 return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer;
}
const db=new Catalog(JSON.parse(readFileSync("public/assets/atlas/study/index.json","utf8")) as IndexData);
const direction=new V(0,0,-1);

// Shoot the mounted surfaces, not the silhouette or a baked cross section.
// Keep the side flag interpolated by clipping, including the two end annuli.
function probe(body:Fragment,visible=false){
 const list=body.surfaces.filter(s=>visible?s.id!=="fish-wall":s.id===id);
 const objects=list.map(s=>new T.Mesh(s.geometry,s.material));
 const ray=new T.Raycaster();
 return (at:T.Vector3)=>{
  ray.set(new V(at.x,at.y,100),direction);
  const all=ray.intersectObjects(objects,false);
  return all.filter((h,i)=>!i||h.distance-all[i-1].distance>.00001).map(h=>{
   const s=list[objects.findIndex(o=>h.object===o)];
   return {part:s.id,face:!!s.face,z:h.point.z,side:s.geometry.attributes.gutFrame?.getW(h.face!.a)};
  });
 };
}

test("mounted carp: a shallow incision exposes a floor and a deeper pass reveals the opposite lining",async t=>{
 t.mock.method(modelBuffers,"read",localBundle);
 const tray=new Tray(),other=new Tray(),signal=new AbortController().signal;
 t.after(()=>{tray.dispose();other.dispose()});
 assert.ok(await tray.add(new SpecimenDeck("fish",db),true));
 const source=tray.current.body,member=(key:string)=>source.surfaces.find(s=>s.id===key)!;
 const gut=member(id).geometry,p=gut.attributes.position;
 assert.equal(source.deck.carpRevision,3);
 assert.ok(fittedGut(gut));assert.ok(fittedTrunk(member("fish-muscle").geometry));
 assert.ok(fittedOperculum(member("fish-operculum").geometry));
 assert.ok(closedSurface(gut));assert.equal(p.count,8100);
 assert.equal(gut.attributes.gutFrame.count,p.count);
 const centers=Array.from({length:225},(_,j)=>{
  const c=new V();
  for(let k=0;k<18;k++)c.add(new V().fromBufferAttribute(p,j*18+k));
  return c.multiplyScalar(1/18);
 });
 const first=probe(source),exposed=probe(source,true);
 const stations=[174,176,178,180,182,184,186,187,188,189,190,191,192,193,194];
 const samples=stations.map(j=>{
  const v=centers[j],h=exposed(v)[0];
  assert.equal(h?.part,id);assert.equal(h.side,0);
  return new V(v.x,v.y,h.z);
 });
 const eye=samples.reduce((s,v)=>s.add(v),new V()).divideScalar(samples.length).add(new V(0,0,300));
 const path=(reach:number)=>curvedPath(samples,eye,n=>extent(gut,n).min,reach,9)!;
 const thin=path(2),deep=path(6);
 assert.ok(thin&&deep&&thin.segments.length>4);
 assert.equal(await tray.incise(thin,true,undefined,signal,id),"ok");
 const floor=probe(tray.current.body),shallow=tray.current.body;
 assert.equal(await tray.incise(deep,true,undefined,signal,id),"ok");
 const opened=probe(tray.current.body);
 assert.equal(tray.state.items.length,1);
 function check(hit:ReturnType<typeof probe>){
  for(const dot of samples.slice(1,-1)){
   const a=first(dot),b=floor(dot),c=hit(dot);
   assert.deepEqual(a.slice(0,4).map(h=>h.side),[0,1,1,0]);
   assert.ok(b[0].face&&b[0].z<a[0].z&&b[0].z>a[1].z);
   assert.ok(Math.abs(a[0].z-b[0].z-thin.depth)<.0002);
   assert.equal(c[0].side,1);assert.equal(c.length,a.length-2);
   for(const [k,h] of c.entries()){
    assert.equal(h.side,a[k+2].side);assert.ok(Math.abs(h.z-a[k+2].z)<.0005);
   }
  }
  for(const j of [11,28,76,111,135,162,202,216]){
   const a=first(centers[j]),b=hit(centers[j]);
   assert.equal(a.length,b.length);
   a.forEach((h,i)=>assert.ok(Math.abs(h.z-b[i].z)<.0005,"an unrelated turn moved"));
  }
 }
 check(opened);
 const file=describe(tray.state,"内壁");
 assert.ok(validFile(file));
 tray.undo();assert.equal(tray.current.body,shallow);
 await rebuild(other,db,await unpackBench(new Blob([packBench(file)])),"cpu",signal,()=>{});
 check(probe(other.current.body));
});

// A central section reaches muscle first. Deeper sections pass into
// the body cavity. Neither result should depend on the fin posture.
function assertAbdominalFloor(wall:Surface,lining:T.Material){
 const ray=new T.Ray(new T.Vector3(-9.17,.47,90),new T.Vector3(0,0,-1));
 const a=new T.Vector3(),b=a.clone(),c=a.clone(),hit=a.clone();
 const front=(g:T.BufferGeometry)=>{
  const p=g.attributes.position,I=g.index!;
  let z=-Infinity;
  for(let i=0;i<I.count;i+=3){
   a.fromBufferAttribute(p,I.getX(i));b.fromBufferAttribute(p,I.getX(i+1));c.fromBufferAttribute(p,I.getX(i+2));
   if(ray.intersectTriangle(a,b,c,false,hit))z=Math.max(z,hit.z);
  }
  return z;
 };
 const top=front(wall.geometry);
 assert.ok(Number.isFinite(top));
 for(const [depth,expected] of [[6.5,true],[13,false]] as const){
  const cut=nativeFaces(wall,new T.Plane(new T.Vector3(0,0,1),depth-top),lining);
  assert.ok(cut);
  try{
   for(const side of [cut.positive,cut.negative]){
    assert.equal(side.some(s=>Number.isFinite(front(s.geometry))),expected,"flank depth "+depth);
   }
  }finally{for(const s of [...cut.positive,...cut.negative])s.geometry.dispose()}
 }
}

function checkAbdomen(body:Fragment){
 const wall=body.surfaces.find(s=>s.id==="fish-wall")!;
 const material=body.deck.liningFor(wall);
 assert.ok(material);
 assertAbdominalFloor(wall,material);
}

test("two mounted fin postures survive partition, validation, transfer and regrouping",async t=>{
 t.mock.method(modelBuffers,"read",localBundle);
 const tray=new Tray(),copy=new Tray(),signal=new AbortController().signal;
 t.after(()=>{tray.dispose();copy.dispose()});
 const fin="fish-pectoral";
 assert.ok(await tray.add(new SpecimenDeck("fish",db,false,3,false),true));
 const find=(b:Fragment)=>b.surfaces.find(s=>s.id===fin)!.geometry.attributes.position.array;
 checkAbdomen(tray.current.body);
 const free=find(tray.current.body);
 assert.ok(await tray.add(new SpecimenDeck("fish",db,false,3,true),true));
 checkAbdomen(tray.current.body);
 const tucked=find(tray.current.body);
 assert.equal(tucked.length,free.length);
 assert.ok(tucked.some((q,i)=>Math.abs(q-free[i])>5));
 assert.ok(tray.detach([fin]));
 const file=describe(tray.state,"鳍的姿态");
 assert.equal(file.sources.length,3);assert.ok(validFile(file));
 const sibs=file.sources.filter(s=>s.folded);
 assert.equal(sibs.length,2);assert.equal(sibs[0].set,sibs[1].set);
 for(const [key,value] of [["folded",false],["folded",1],["folded",null],["carp",2],["carp",1],["carp",undefined]] as const){
  const bad=structuredClone(file);
  for(const v of bad.sources.filter(s=>s.folded))Reflect.set(v,key,value);
  assert.ok(!validFile(bad));
 }
 const mixed=structuredClone(file);
 delete mixed.sources.find(s=>s.folded)!.folded;
 assert.ok(!validFile(mixed));
 await rebuild(copy,db,await unpackBench(new Blob([packBench(file)])),"cpu",signal,()=>{});
 assert.equal(copy.current.body.deck.folded,true);
 assert.deepEqual(find(copy.current.body),tucked);
 assert.equal(copy.uncut.length,2);assert.ok(copy.join());
 const pieces=copy.state.items.map(s=>s.body);
 assert.equal(pieces.length,2);assert.deepEqual(find(pieces.find(p=>!p.deck.folded)!),free);
 assert.deepEqual(find(pieces.find(p=>p.deck.folded)!),tucked);
});

test("carp bladder sections expose the wall on both sides and preserve the communicating lumen",async t=>{
 t.mock.method(modelBuffers,"read",localBundle);
 const deck=new SpecimenDeck("fish",db);
 t.after(()=>deck.dispose());
 const whole=await deck.load(true),wall=whole.surfaces.find(s=>s.id==="fish-bladder")!;
 assert.ok(closedSurface(wall.geometry));
 assert.equal(wall.geometry.attributes.position.count,6814);
 assert.equal(wall.geometry.index!.count,3*13624);
 const m=new T.MeshBasicMaterial({side:T.DoubleSide});t.after(()=>m.dispose());
 for(const x of [-68.08,-35.97,-10.06]){
  const partition=await deck.divide([wall],[],new T.Plane(new V(1,0,0),-x),true);
  assert.ok(partition);
  for(const half of [partition.positive,partition.negative]){
   const faces=half.filter(s=>s.face);assert.ok(faces.length);
   const meshes=faces.map(s=>new T.Mesh(s.geometry,m));
   const box=new T.Box3().setFromObject(meshes[0]);
   for(const b of meshes.slice(1))box.expandByObject(b);
   const center=box.getCenter(new V());
   assert.ok(Math.abs(center.x-x)<.001);
   const ray=new T.Raycaster();
   const hit=(z:number)=>{
    ray.set(new V(x-1,center.y,z),new V(1,0,0));
    return ray.intersectObjects(meshes,false).length>0;
   };
   assert.ok(!hit(center.z));
   const extent=box.max.z-center.z;
   for(const side of [-1,1]){
    let through=0;
    for(let k=1;k<=100;k++)if(hit(center.z+side*extent*k/100))through++;
    assert.ok(through>1&&through<60);
   }
   for(const s of half)s.geometry.dispose();
  }
 }
});
