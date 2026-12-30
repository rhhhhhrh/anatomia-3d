import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import type {Catalog} from "../app/atlas/catalog";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import {Tray,moveItem} from "../app/atlas/porcine/Tray";
import {describe,validFile,writeFile,readFiles,type BenchFile} from "../app/atlas/porcine/benchFiles";
import {rebuild} from "../app/atlas/porcine/rebuildBench";

const V=T.Vector3,P=T.Plane;
const db={} as Catalog;
const deck=()=>new SpecimenDeck("pig-eye",db);
const read=(file:BenchFile)=>JSON.parse(JSON.stringify(file)) as BenchFile;
function metadata(tray:Tray){
 return tray.state.items.map(({body})=>({
  uid:body.uid,planes:body.constraints.map(p=>p.normal.toArray().concat(p.constant)),
  holes:body.holes.map(k=>k.map(p=>p.normal.toArray().concat(p.constant))),
  center:body.center.toArray(),size:body.radius,
  meshes:body.surfaces.map(s=>s.geometry.attributes.position.count)
 }));
}
test("A native workbench file reconstructs a plug, the remaining pocket, a second specimen, marks and additional cuts",async t=>{
 const source=new Tray(),dst=new Tray();t.after(()=>{source.dispose();dst.dispose()});
 assert.ok(await source.add(deck(),true));
 source.mark(new V(0,0,.82),"取样");
 source.mark(new V(.73,0,.08),"保留");
 assert.ok(await source.sample([
  new P(new V(1,0,0),.23),new P(new V(-1,0,0),.23),
  new P(new V(0,1,0),.23),new P(new V(0,-1,0),.23),
  new P(new V(0,0,1),-.18)
 ],true));
 const plug=source.current.body;
 assert.ok(source.turn(new V(1,0,0),.72));
 const items=moveItem(source.state.items,plug,new T.Vector2(),2);
 assert.ok(items);source.commit({items},"dish");
 source.select(source.state.items.find(i=>i.body!==plug)!.body.uid);
 assert.ok(await source.cut(new P(new V(1,0,0),-.07),true));
 assert.ok(await source.add(deck(),true));
 const file=read(describe(source.state,"对照"));
 assert.equal(file.sources.length,2);assert.equal(file.items.length,4);
 assert.equal(file.marks[0].body,plug.uid);
 assert.ok(JSON.stringify(file).length<2600);
 assert.ok(await dst.add(deck(),true));const start=dst.state;
 const progress:number[]=[];
 await rebuild(dst,db,file,"cpu",new AbortController().signal,i=>progress.push(i));
 assert.deepEqual(progress,[1,2,3,4]);
 assert.deepEqual(metadata(dst),metadata(source));
 const after=describe(dst.state,file.title);
 assert.deepEqual({...after,date:0},{...file,date:0});
 dst.undo();assert.equal(dst.state,start);dst.redo();
 assert.equal(dst.state.items.length,4);
 assert.ok(dst.mark(new V(),"追加")>Math.max(...file.marks.map(m=>m.uid)));
 assert.ok(await dst.cut(new P(new V(0,1,0),0),true));
 assert.equal(new Set(dst.state.items.map(t=>t.body.uid)).size,5);
});
test("A thin slice stays reproducible after both of its siblings are discarded",async t=>{
 const tray=new Tray();t.after(()=>tray.dispose());
 assert.ok(await tray.add(deck(),true));
 tray.mark(new V(0,0,.77),"视野甲");
 assert.ok(await tray.slab(new P(new V(0,1,0),0),.25,true));
 const kept=tray.current.body.uid;
 for(const row of [...tray.state.items])if(row.body.uid!==kept){tray.select(row.body.uid);tray.remove()}
 const file=describe(tray.state,"薄片");
 assert.equal(tray.cuts,2);
 const before=metadata(tray);
 await rebuild(tray,db,read(file),"gpu",new AbortController().signal,()=>{});
 assert.deepEqual(metadata(tray),before);assert.equal(tray.cuts,2);
 assert.equal(tray.current.body.uid,kept);
 assert.equal(tray.state.marks[0].body,kept);
});
test("Cancellation and invalid geometry do not modify an existing tray",async t=>{
 const tray=new Tray();t.after(()=>tray.dispose());
 assert.ok(await tray.add(deck(),true));
 assert.ok(await tray.cut(new P(new V(1,0,0),0),true));
 const file=describe(tray.state,"撤回");
 const before=tray.state;
 const controller=new AbortController();
 await assert.rejects(rebuild(tray,db,file,"cpu",controller.signal,n=>{if(n===2)controller.abort()}));
 assert.equal(tray.state,before);
 const signal=new AbortController();
 await assert.rejects(rebuild(tray,db,file,"cpu",signal.signal,n=>{
  if(n===2)setTimeout(()=>signal.abort(),0);
 }),{name:"AbortError"});
 assert.equal(tray.state,before);
 const root=file.sources[0].root;assert.notEqual(typeof root,"number");
 if(typeof root!=="number")root.planes[0][3]=8000;
 await assert.rejects(rebuild(tray,db,file,"cpu",new AbortController().signal,()=>{}));
 assert.equal(tray.state,before);
 assert.ok(tray.canUndo);tray.undo();assert.equal(tray.state.items.length,1);
});
test("Only known models, finite transforms, unique leaves and valid mark references enter the desk",async t=>{
 const tray=new Tray();t.after(()=>tray.dispose());
 assert.ok(await tray.add(deck(),true));tray.mark(new V(0,0,.82),"test");
 const initial=describe(tray.state,"测试");
 for(const mutate of [
  (f:BenchFile)=>f.sources[0].id="https://localhost/other.glb",
  (f:BenchFile)=>f.sources[0].root={planes:[[1,0,0,0]],positive:1,negative:1},
  (f:BenchFile)=>f.items[0].xy=[Infinity,0],
  (f:BenchFile)=>f.items[0].attitude=[0,0,0,0],
  (f:BenchFile)=>f.marks[0].body=94,
  (f:BenchFile)=>f.marks[0].local=[0,NaN,1],
  (f:BenchFile)=>f.items[0].dish=1,
  (f:BenchFile)=>f.sources[0].root={planes:[[0,0,0,1]],positive:1,negative:null}
 ]){
  const f=read(initial);mutate(f);assert.equal(validFile(f),false);
 }
 for(const data of [null,[],true,"",{},undefined,initial.items])assert.equal(validFile(data),false);
 const store=new Map<string,string>();
 const storage={getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>{store.set(k,v)},removeItem:(k:string)=>{store.delete(k)}};
 const empty=readFiles(storage)[0];
 writeFile(storage,empty,initial);
 assert.deepEqual(readFiles(storage)[0].file,initial);
 assert.throws(()=>writeFile(storage,empty,null),/changed/);
 store.set([...store.keys()][0],"{broken");
 const corrupt=readFiles(storage)[0];assert.equal(corrupt.file,undefined);
 writeFile(storage,corrupt,null);assert.equal(store.size,0);
});
