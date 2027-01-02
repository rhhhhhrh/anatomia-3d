import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import test,{type TestContext} from "node:test";
import * as T from "three";
import {Catalog,assetRoot,imageUrl} from "../app/atlas/catalog";
import {assemblies,assemblyOf,opening} from "../app/atlas/porcine/assemblyCatalog";
import {describe,validFile} from "../app/atlas/porcine/benchFiles";
import {rebuild} from "../app/atlas/porcine/rebuildBench";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import {Tray} from "../app/atlas/porcine/Tray";

const db=new Catalog(JSON.parse(readFileSync("public"+assetRoot+"/index.json","utf8")));
const V=T.Vector3;
function nativeAssets(t:TestContext){
 t.mock.method(globalThis,"fetch",async(url:string)=>{
  const src=url.split("?")[0];
  assert.match(src,/^\/assets\/atlas\/study\/models\/[\w-]+\.glb$/);
  return new Response(new Uint8Array(readFileSync("public"+src)));
 });
}

test("All assemblies reference real components, distinct reference frames and thumbnails",()=>{
 const keys=assemblies.flatMap(g=>g.parts);
 assert.equal(assemblies.length,12);
 assert.equal(keys.length,266);
 assert.equal(new Set(keys).size,keys.length);
 for(const g of assemblies){
  assert.ok(existsSync("public"+imageUrl(g.thumb)),g.thumb);
  const access=opening(g,g.parts);
  assert.ok(access,g.id);
  assert.equal(new Set(access.ids).size,access.ids.length);
  assert.equal(opening(g,access.ids),undefined);
  for(const id of g.parts){
   assert.equal(assemblyOf(id),g);
   assert.ok(db.byId.has(id),id);
  }
 }
});

for(const group of assemblies)test(group.id+" · lift, label, rotate, save and reassemble the native meshes",async t=>{
 nativeAssets(t);
 const tray=new Tray(),copy=new Tray();
 t.after(()=>{tray.dispose();copy.dispose()});
 const deck=new SpecimenDeck(group.id,db);
 assert.ok(await tray.add(deck,true));
 const initial=tray.current.body;
 const extra=group.id==="fish"?["fish-operculum-far","fish-lateral-far"]:[];
  assert.deepEqual(initial.parts,[...group.parts,...extra].sort());
 const preset=opening(group,initial.parts)!;
 const keep=initial.parts.find(id=>!preset.ids.includes(id))!;
 assert.equal(tray.detach(initial.parts),false);
 assert.equal(tray.detach(["bogus"]),false);
 assert.equal(tray.detach([]),false);
 assert.equal(tray.current.body,initial);
 for(const key of [keep,preset.ids[0]]){
  const surface=initial.surfaces.find(s=>s.id===key)!;
  const point=new V().fromBufferAttribute(surface.geometry.attributes.position,0);
  tray.mark(point,"标本 "+key,key);
 }
 assert.ok(tray.detach(preset.ids,true));
 assert.ok(tray.current.body.parts.includes(keep));
 const [main,extracted]=tray.state.items;
 assert.deepEqual(tray.state.marks.map(m=>m.body),[main.body.uid,extracted.body.uid]);
 assert.equal(tray.cuts,0);
 assert.equal(tray.siblings.length,0);
 assert.equal(extracted.body.scale,initial.scale);
 assert.equal(extracted.body.surfaces[0],initial.surfaces.find(s=>s.id===extracted.body.surfaces[0].id));
 assert.ok(tray.turn(new V(0,0,1),.08));
 const file=describe(tray.state,"实验记录");
 assert.ok(validFile(file));
 assert.equal(file.sources.length,2);
 assert.equal(file.sources[0].set,file.sources[1].set);
 const bad=structuredClone(file);
 bad.sources[0].parts!.push(preset.ids[0]);
 assert.equal(validFile(bad),false);
 const invalidMark=structuredClone(file);
 invalidMark.marks[0].part=preset.ids[0];
 assert.equal(validFile(invalidMark),false);
 await rebuild(copy,db,JSON.parse(JSON.stringify(file)),"cpu",new AbortController().signal,()=>{});
 assert.equal(copy.models.length,1);
 assert.equal(copy.uncut.length,2);
 assert.ok(copy.join());
 assert.equal(copy.state.items.length,1);
 assert.deepEqual(copy.current.body.parts,initial.parts);
 assert.equal(copy.current.body.radius,initial.radius);
 assert.equal(copy.state.marks.length,tray.state.marks.length);
 // JSON normalises signed zero. Compare the native positions geometrically.
 for(const [i,m] of tray.state.marks.entries())assert.equal(copy.state.marks[i].local.distanceTo(m.local),0);
 assert.ok(copy.state.marks.every(m=>m.body===copy.current.body.uid));
 copy.undo();assert.equal(copy.state.items.length,2);
 copy.redo();assert.equal(copy.state.items.length,1);
});

test("Separate specimens of the same species cannot absorb one another's tissues",async t=>{
 nativeAssets(t);
 const tray=new Tray();
 const cancel=globalThis.cancelAnimationFrame;
 globalThis.cancelAnimationFrame??=()=>{};
 t.after(()=>{
  tray.dispose();
  if(cancel)globalThis.cancelAnimationFrame=cancel;
  else Reflect.deleteProperty(globalThis,"cancelAnimationFrame");
 });
 const add=()=>tray.add(new SpecimenDeck("frog",db),true);
 assert.ok(await add());
 assert.ok(await add());
 assert.equal(tray.join(),false);
 assert.ok(tray.detach(["frog-spleen"]));
 assert.equal(tray.current.body.cuttable,true);
 assert.equal(tray.uncut.length,2);
 const file=describe(tray.state,"两组");
 assert.ok(validFile(file));
 assert.notEqual(file.sources[0].set,file.sources[1].set);
 const malformed=structuredClone(file);
 malformed.sources[0].set=file.sources[1].set;
 assert.equal(validFile(malformed),false);
 const source=tray.current.body;
 const plane=new T.Plane(new V(0,1,0),-source.center.y);
 assert.ok(await tray.cut(plane,true));
 assert.equal(tray.cuts,1);
 assert.equal(tray.siblings.length,2);
 assert.ok(tray.siblings[0].xy.distanceTo(tray.siblings[1].xy)<.5);
 assert.equal(tray.join(),false);
 assert.ok(validFile(describe(tray.state,"两组分切")));
 tray.undo();assert.equal(tray.siblings.length,0);assert.ok(tray.join());
 assert.equal(tray.state.items.length,2);
});

function newFrog(t:TestContext){
 nativeAssets(t);
 const tray=new Tray(),copy=new Tray();
 const cancel=globalThis.cancelAnimationFrame;
 globalThis.cancelAnimationFrame??=()=>{};
 t.after(()=>{
  tray.dispose();copy.dispose();
  if(cancel)globalThis.cancelAnimationFrame=cancel;
  else Reflect.deleteProperty(globalThis,"cancelAnimationFrame");
 });
 return {tray,copy};
}
const cutout=()=>[new T.Plane(new V(1,0,0),4),new T.Plane(new V(-1,0,0),4),
 new T.Plane(new V(0,1,0),10),new T.Plane(new V(0,-1,0),-2),new T.Plane(new V(0,0,1),0)];

function firstPart(tray:Tray){
 const {body}=tray.current;
 const ray=new T.Raycaster(new V(0,-6,200),new V(0,0,-1));
 return ray.intersectObjects(body.surfaces.map(s=>{
  const m=new T.Mesh(s.geometry,s.material);
  m.name=s.id!;
  return m;
 }),false)[0]?.object.name;
}
test("An opening reveals the next structure in place, persists after recuts and keeps coincident marks separate",async t=>{
 const {tray,copy}=newFrog(t);
 assert.ok(await tray.add(new SpecimenDeck("frog",db),true));
 const original=tray.current.body,uid=original.uid;
 const protectedSurface=original.surfaces.find(s=>s.id==="frog-liver")!;
 assert.equal(firstPart(tray),"frog-wall");
 tray.mark(new V(0,-6,20),"覆盖层","frog-wall");
 tray.mark(new V(0,-6,13),"下方","frog-liver");
 assert.equal(await tray.sample(cutout(),true),false);
 assert.equal(await tray.sample(cutout(),true,undefined,undefined,"fish-operculum"),false);
 assert.equal(await tray.cut(new T.Plane(new V(1,0,0),1),true,tray.current,"missing-part"),false);
 assert.equal(tray.current.body,original);
 assert.ok(await tray.sample(cutout(),true,undefined,undefined,"frog-wall"));
 assert.equal(tray.current.body.uid,uid);
 assert.equal(firstPart(tray),"frog-liver");
 assert.equal(tray.current.body.parts.length,31);
 assert.ok(tray.current.body.surfaces.includes(protectedSurface));
 assert.equal(tray.current.body.records.size,1);
 assert.equal(tray.current.body.records.get("frog-wall")?.holes.length,1);
 assert.equal(tray.siblings.length,2);
 assert.equal(tray.state.marks[0].body,tray.state.items[1].body.uid);
 assert.equal(tray.state.marks[1].body,uid);
 tray.undo();assert.equal(tray.current.body,original);assert.equal(firstPart(tray),"frog-wall");
 tray.redo();assert.equal(firstPart(tray),"frog-liver");
 const plane=new T.Plane(new V(1,.19,0).normalize(),1.1);
 assert.ok(await tray.cut(plane,true,tray.current,"frog-wall"));
 assert.equal(tray.cuts,2);
 assert.equal(firstPart(tray),"frog-liver");
 const stomach=tray.current.body.member("frog-stomach")!;
 assert.ok(await tray.slab(new T.Plane(new V(0,1,0),-stomach.center.y),3.6,true,"frog-stomach"));
 assert.equal(tray.current.body.records.size,2);
 assert.equal(tray.siblings.length,5);
 assert.equal(tray.cuts,4);
 assert.equal(tray.state.items.length,5);
 const file=describe(tray.state,"原位对照");
 assert.deepEqual(file.items[0].mounted,["frog-stomach","frog-wall"]);
 assert.equal(file.sources.length,3);
 const bad=structuredClone(file);
 delete bad.items[0].mounted;assert.equal(validFile(bad),false);
 bad.items[0].mounted=["frog-wall"];assert.equal(validFile(bad),false);
 bad.items[0].mounted=["frog-wall","frog-stomach","frog-rectum"];assert.equal(validFile(bad),false);
 const foreign=structuredClone(file);
 foreign.sources.find(s=>s.parts?.includes("frog-stomach"))!.set=2;
 assert.equal(validFile(foreign),false);
 const swapped=structuredClone(file);
 const root=swapped.sources.find(s=>s.parts?.includes("frog-wall"))!.root;
 assert.ok(typeof root!=="number");[root.positive,root.negative]=[root.negative,root.positive];
 assert.equal(validFile(swapped),false);
 await rebuild(copy,db,JSON.parse(JSON.stringify(file)),"cpu",new AbortController().signal,()=>{});
 assert.equal(copy.cuts,4);
 assert.deepEqual(copy.current.body.parts,original.parts);
 assert.equal(firstPart(copy),"frog-liver");
 assert.equal(copy.current.body.records.size,2);
 assert.equal(copy.state.marks[1].body,uid);
 assert.ok(copy.detach(["frog-ventricle"]));
 assert.ok(copy.join());
 assert.equal(copy.current.body.records.size,2);
 assert.ok(copy.detach(["frog-wall"]));
 assert.equal(copy.current.body.holes.length,1);
 assert.equal(copy.current.body.constraints.length,1);
 assert.equal(copy.current.body.parts.length,1);
 assert.equal(copy.siblings.length,3);
 assert.equal(copy.cuts,4);
 assert.ok(validFile(describe(copy.state,"再次分离")));
});

test("A cancelled mounted window cannot damage a live or previously committed assembly",async t=>{
 const {tray}=newFrog(t);
 assert.ok(await tray.add(new SpecimenDeck("frog",db),true));
 const body=tray.current.body;
 const abort=new AbortController();
 await assert.rejects(tray.sample(cutout(),true,()=>abort.abort(),abort.signal,"frog-wall"));
 assert.equal(tray.current.body,body);
 assert.equal(tray.cuts,0);
 assert.ok(await tray.sample(cutout(),true,undefined,undefined,"frog-wall"));
 const held=tray.current.body,geometry=held.surfaces.find(s=>s.id==="frog-wall")!.geometry;
 let freed=0;
 geometry.addEventListener("dispose",()=>{freed++});
 assert.ok(tray.detach(["frog-mouth"],true));
 for(let i=0;i<40;i++)tray.mark(new V(),"r"+i,"frog-wall");
 assert.equal(freed,0);
 assert.equal(firstPart(tray),"frog-liver");
 tray.dispose();
 assert.equal(freed,1);
});
