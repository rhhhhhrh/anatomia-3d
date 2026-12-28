import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {ModelBuffers} from "../app/atlas/bundles";
import {Catalog,assetRoot,isolate,sectionsFor,speciesOptions} from "../app/atlas/catalog";
import {orientation} from "../app/atlas/orientation";
import {specimens,pairs,compareView,comparisonById} from "../app/atlas/comparisons";
import {lessons} from "../app/atlas/learning";

const db=new Catalog(JSON.parse(readFileSync("public"+assetRoot+"/index.json","utf8")));
test("the gallery includes all animal species and lessons and all its previews can be opened",()=>{
  const genera=specimens.map(s=>s.kind);
  assert.deepEqual(genera,speciesOptions.map(s=>s.id).filter(id=>id!=="human"));
  const paired=new Set(pairs.flatMap(pair=>pair.examples.map(ex=>db.preset(ex.section).species)));
  for(const card of specimens){
    const view=db.preset(card.section);
    assert.equal(view.preset,card.section);
    assert.equal(view.species,card.kind);
    assert.ok(view.ids.length>1);
    assert.ok(paired.has(card.kind),card.name);
    const sections=sectionsFor(card.kind);
    assert.ok(lessons.some(lesson=>sections.some(s=>s.id===lesson.section)),card.name);
  }
});

test("all side-by-side topics offer valid sections, clickable structures, solo, return and fallback",()=>{
  assert.equal(new Set(pairs.map(p=>p.id)).size,pairs.length);
  assert.equal(new Set(pairs.map(p=>p.topic)).size,pairs.length);
  assert.equal(comparisonById(null),undefined);
  assert.equal(comparisonById("missing"),undefined);
  for(const p of pairs){
    assert.equal(comparisonById(p.id),p);
    assert.equal(p.examples.length,2);
    assert.notEqual(p.examples[0].section,p.examples[1].section);
    for(const ex of p.examples){
      const section=db.preset(ex.section);
      assert.equal(section.preset,ex.section);
      const group=ex.picks??section.ids;
      assert.ok(group.length>1&&group.includes(ex.key),ex.name);
      assert.equal(new Set(group).size,group.length,ex.section);
      assert.ok(group.every(id=>section.ids.includes(id)),ex.section);
      assert.ok(ex.fade?.every(id=>group.includes(id))??true);
      assert.equal(compareView(db,ex,"missing",false,1).selected,ex.key);
      for(const id of group){
        const solo=compareView(db,ex,id,true,2);
        assert.deepEqual(solo.ids,[id]);
        assert.deepEqual(solo.fitting,[id]);
        assert.deepEqual(solo.opacity,{});
        const restored=compareView(db,ex,id,false,3);
        assert.deepEqual(restored.ids,group);
        assert.equal(restored.cameraId,3);
        assert.equal(restored.selected,id);
        assert.equal(restored.opacity[id],undefined);
        for(const key of ex.fade??[])if(key!==id)assert.ok(restored.opacity[key]<1);
      }
    }
  }
});
function sample(seed=1,size=32){
  const bytes=new ArrayBuffer(size);
  const header=new DataView(bytes);
  for(const [i,n] of [0x46546c67,2,size].entries())header.setUint32(i*4,n,true);
  header.setUint8(size-1,seed);
  const pkg={size,hash:createHash("sha256").update(new Uint8Array(bytes)).digest("hex").slice(0,16)};
  return {bytes,pkg};
}
test("the anatomical axes follow the specific model plate, including after isolation",()=>{
  for(const [section,front,left,top] of [
     ["hand","正面","左侧","上方"],["fish-overview","侧面","尾侧","背侧"],
     ["rat-trunk","侧面","头侧","背侧"],["frog-heart","腹侧","左侧","头侧"],
     ["bird-flight","背侧","翼尖侧","上方"],["bird-inside","侧面","尾侧","背侧"],
     ["worm-cross","头端","左侧","背侧"],["worm-inside","侧面","尾侧","背侧"],
     ["locust-flight","背侧","右侧","头端"],["locust-head","侧面","尾侧","背侧"],
  ]){
    const base=db.preset(section);
    for(const v of [base,isolate(base,db)]){
      const {labels,axes}=orientation(v,db.byId.get(v.selected)!);
      assert.equal(labels.front,front,section);
      assert.equal(labels.left,left,section);
      assert.equal(labels.top,top,section);
      assert.equal(new Set(Object.values(labels)).size,7);
      assert.deepEqual(axes.map(([id])=>id),["x","y","z"]);
    }
  }
});
test("model cache is bounded, respects recency, content and manual invalidation",async()=>{
  const cache=new ModelBuffers(64),signal=new AbortController().signal;
  let count=0;
  const read=(url:string,item=sample())=>cache.read(url,item.pkg,signal,async()=>{
    count++;return new Response(item.bytes);
  });
  const a=await read("a");
  await read("b");assert.equal(a,await read("a"));
  await read("c");assert.equal(count,3);assert.equal(cache.size,64);
  assert.equal(a,await read("a"));
  await read("b");assert.equal(count,4);
  await read("a",sample(2));assert.equal(count,5);
  cache.drop("a");assert.equal(cache.size,32);
  await read("x",sample(3,80));assert.equal(cache.size,32);
});
test("broken headers, short reads, HTTP errors and same-size corruption never poison a retry",async()=>{
  const cache=new ModelBuffers(),signal=new AbortController().signal;
  const {pkg,bytes}=sample();
  for(const response of [new Response(null,{status:404}),new Response(bytes.slice(1)),
      new Response(new ArrayBuffer(pkg.size)),new Response(sample(3).bytes)]){
    await assert.rejects(cache.read("test",pkg,signal,async()=>response));
    assert.equal(cache.size,0);
  }
  await cache.read("test",pkg,signal,async()=>new Response(bytes));
  assert.equal(cache.size,pkg.size);
});
test("a slow download has an explicit timeout, an unmounted view cancels immediately",async()=>{
  const cache=new ModelBuffers(64,30),controller=new AbortController();
  const read=()=>cache.read("test",sample().pkg,controller.signal,(_url,{signal})=>
    new Promise<Response>((_,reject)=>signal.addEventListener("abort",()=>reject(signal.reason),{once:true})));
  await assert.rejects(read(),{name:"TimeoutError"});
  const loading=read();
  controller.abort();
  await assert.rejects(loading,{name:"AbortError"});
  await assert.rejects(read(),{name:"AbortError"});
  assert.equal(cache.size,0);
});
test("a stalled body or an overlong stream is cancelled and cannot enter the cache",async()=>{
 const {bytes,pkg}=sample();
 const cache=new ModelBuffers(80,30);
 for(const count of [8,64]){
   let cancelled=false;
   const body=new ReadableStream<Uint8Array>({
     start(stream){stream.enqueue(count>bytes.byteLength?new Uint8Array(count):new Uint8Array(bytes,0,count))},
     cancel(){cancelled=true}
   });
   await assert.rejects(cache.read("test",pkg,new AbortController().signal,async()=>new Response(body)),
     count>bytes.byteLength?/Unexpected model size/:/timed out/);
   assert.ok(cancelled);
   assert.equal(cache.size,0);
 }
});
