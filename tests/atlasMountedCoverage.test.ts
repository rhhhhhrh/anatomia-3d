import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import test from "node:test";
import type * as T from "three";
import {modelBuffers} from "../app/atlas/bundles";
import {Catalog,type IndexData} from "../app/atlas/catalog";
import {alignedCut} from "../app/atlas/dissection";
import {sectionPlane} from "../app/atlas/sectionPose";
import {alternativePlane,assemblies,detailed,individual,opening,canSection} from "../app/atlas/porcine/assemblyCatalog";
import {describe,validFile} from "../app/atlas/porcine/benchFiles";
import {rebuild} from "../app/atlas/porcine/rebuildBench";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import {Tray} from "../app/atlas/porcine/Tray";
import type {Surface} from "../app/atlas/porcine/serialSection";

const db=new Catalog(JSON.parse(readFileSync("public/assets/atlas/study/index.json","utf8")) as IndexData);

// Keep the actual GLTFLoader, assembly finishes, detailed cuts and clipping.
// The only browser boundary here is the local bundle read and Studio cleanup.
async function localBundle(url:string,pkg:{size:number},signal:AbortSignal){
 signal.throwIfAborted();
 const path=url.split("?")[0];
 assert.match(path,/^\/assets\/atlas\/study\/models\/[\w-]+\.glb$/);
 const bytes=readFileSync("public"+path);
 assert.equal(bytes.byteLength,pkg.size);
 return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer;
}

function signature(s:Surface){
 const g=s.geometry,h=createHash("sha256");
 const m=s.material as T.MeshStandardMaterial;
 for(const name of Object.keys(g.attributes).sort()){
  const attr=g.attributes[name];
  h.update([name,attr.itemSize,attr.normalized,attr.array.constructor.name].join("/"));
  h.update(attr.array);
 }
 if(g.index)h.update(g.index.array);
 if(m.map)h.update((m.map as T.DataTexture).image.data as Uint8Array);
 return [s.id,s.label,!!s.primary,!!s.face,!!s.region,s.wallInward?.toArray(),
  m.color.getHex(),m.roughness,m.vertexColors,m.map?.image.width,m.map?.image.height,h.digest("hex")];
}

function checkSide(surfaces:Surface[],id:string){
 assert.ok(surfaces.every(s=>s.id===id),id);
 assert.ok(surfaces.some(s=>s.primary),id);
 const face=surfaces.find(s=>s.face);
 assert.ok(face&&face.geometry.attributes.position.count>=3,id);
 const m=face.material as T.MeshStandardMaterial;
 // Current covers use the refitted native mesh. The old cover
 // remains a separate detailed package for legacy benches.
 const usePackage=detailed.has(id)&&id!=="fish-operculum";
 assert.equal(!!m.map,usePackage,id+" wrong section engine");
 assert.equal(!!face.region,usePackage,id);
 if(!usePackage)assert.ok(face.geometry.attributes.color&&m.vertexColors,id);
}

async function replay(tray:Tray,name:string){
 // One complete round-trip per assembly, including all positive siblings.
 // Grouping the operations avoids loading the same GLB for each cut.
 const file=JSON.parse(JSON.stringify(describe(tray.state,name)));
 assert.ok(validFile(file),name);
 const other=new Tray();
 try{
  await rebuild(other,db,file,"cpu",new AbortController().signal,()=>{});
  assert.equal(other.cuts,tray.cuts,name);
  const copy=describe(other.state,name);
  assert.deepEqual({...copy,date:0},{...file,date:0},name+" recipe or layout");
  for(const [i,{body}] of tray.state.items.entries()){
   const restored=other.state.items[i].body;
   assert.deepEqual(restored.parts,body.parts,name);
   assert.notEqual(restored.deck,body.deck,name);
   assert.equal(restored.deck,other.current.body.deck,name);
   assert.deepEqual(restored.surfaces.map(signature),body.surfaces.map(signature),name+" #"+body.uid);
  }
 }finally{other.dispose()}
}

// Y at 50% is the panel default. It passes through the empty space between
// the shells of exactly three current members. Exercise an actual alternate
// setting rather than silently retrying until an arbitrary cut succeeds.
const alternate=new Map([
 ["locust-ocelli",alignedCut("z",50)],["locust-spring",alignedCut("y",25)],
 ["worm-ganglia",alignedCut("z",50)]
]);

test("mounted bench: every advertised member cuts and replays in its original assembly",async t=>{
 t.mock.method(modelBuffers,"read",localBundle);
 if(typeof globalThis.cancelAnimationFrame==="undefined"){
  globalThis.cancelAnimationFrame=()=>{};
  t.after(()=>{Reflect.deleteProperty(globalThis,"cancelAnimationFrame")});
 }
 const seen=new Set<string>();
 assert.equal(assemblies.length,12);
 assert.equal(assemblies.flatMap(g=>g.parts).length,266);
 assert.equal(individual.size,132);
 assert.equal(detailed.size,8);
 for(const group of assemblies){
  await t.test(group.id,async()=>{
   const tray=new Tray(),deck=new SpecimenDeck(group.id,db);
   try{
    assert.ok(await tray.add(deck,true));
    const original=tray.current.body;
    const parts=group.id==="fish"?[...group.parts,"fish-operculum-far","fish-lateral-far"]:group.parts;
    assert.deepEqual(original.parts,parts.slice().sort());
    assert.equal(original.cuttable,false);
    const keys=parts.filter(k=>canSection(k,deck.carpRevision));
    const fixed=parts.find(k=>!canSection(k,deck.carpRevision))!;
    const keep=original.surfaces.find(s=>s.id===fixed)!;
    tray.mark(original.center.clone().fromBufferAttribute(keep.geometry.attributes.position,0),"fixed",fixed);
    for(const id of parts){
     const current=tray.current,member=current.body.member(id);
     assert.equal(!!member,canSection(id,deck.carpRevision),id);
     if(!member)continue;
     assert.ok(member.cuttable&&!seen.has(id),id);
     const geometry=member.surfaces[0].geometry;
     const middle=sectionPlane(geometry,alignedCut("y",50)),other=alternate.get(id);
     const proposed=alternativePlane(id);
     assert.deepEqual(proposed&&alignedCut(proposed.axis,proposed.percent),other,id);
     if(other){
      const prior=tray.state;
      assert.equal(await tray.cut(middle,true,current,id),false,id+" empty gap");
      assert.equal(tray.state,prior,id);
     }
     const plane=other?sectionPlane(geometry,other):middle;
     assert.ok(await tray.cut(plane,true,current,id),id);
     const core=tray.current.body,loose=tray.state.items.find(i=>i.body.parts.length===1&&i.body.parts[0]===id)!.body;
     assert.equal(core.uid,original.uid,id);
     assert.ok(core.records.has(id),id);
     assert.equal(core.surfaces.find(s=>s.id===fixed),keep,id);
     assert.equal(tray.state.marks[0].body,core.uid,id);
     assert.deepEqual(loose.parts,[id],id);
     checkSide(core.member(id)!.surfaces,id);
     checkSide(loose.surfaces,id);
     seen.add(id);
    }
    if(!keys.length){
     const action=opening(group,original.parts)!;
     assert.ok(tray.detach(action.ids));
     assert.ok(tray.join());
    }
    assert.equal(tray.cuts,keys.length);
    assert.equal(tray.state.items.length,keys.length+1);
    assert.equal(tray.current.body.records.size,keys.length);
    await replay(tray,group.id);
   }finally{tray.dispose()}
  });
 }
 assert.deepEqual(seen,new Set([...individual,"fish-muscle","fish-intestine","fish-operculum-far","fish-body"]));
});
