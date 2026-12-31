import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import type {Catalog} from "../app/atlas/catalog";
import {Tray} from "../app/atlas/porcine/Tray";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import {describe,readFiles,writeFile,type BenchFile} from "../app/atlas/porcine/benchFiles";
import {followTab,readTab,tabTitle,writeTab} from "../app/atlas/porcine/tabBench";
import {rebuild} from "../app/atlas/porcine/rebuildBench";

const db={} as Catalog;
function store(){
 const data=new Map<string,string>();
 let writes=0,reads=0;
 const storage={
  data,full:false,
  get writes(){return writes},get reads(){return reads},
  getItem(k:string){reads++;return data.get(k)??null},
  setItem(k:string,v:string){if(this.full)throw Error("quota");writes++;data.set(k,v)},
  removeItem(k:string){data.delete(k)}
 };
 return ()=>storage;
}
function sample():BenchFile{
 return {version:1,date:1,title:tabTitle,selected:1,sources:[{id:"pig-eye",root:1}],
  items:[{uid:1,xy:[0,0],attitude:[0,0,0,1],dish:0}],marks:[]};
}

test("one opt-in tab recipe follows completed edits, survives a reload and restores through undo",async t=>{
 const tab=store(),other=store(),watch=followTab(tab);
 const tray=new Tray(),fresh=new Tray();
 t.after(()=>{tray.dispose();fresh.dispose()});
 assert.ok(await tray.add(new SpecimenDeck("pig-eye",db),true));
 watch.observe(tray.state);
 const mark=tray.mark(new T.Vector3(.3,0,.76),"观察点");
 watch.observe(tray.state);
 assert.equal(tab().writes,0);
 watch.save(readTab(tab)!,describe(tray.state,tabTitle));
 assert.equal(tab().writes,1);
 assert.equal(readTab(other)?.raw,null);
 const reads=tab().reads;
 for(let i=0;i<120;i++){
  tray.select(tray.current.body.uid);watch.observe(tray.state);
 }
 assert.equal(tab().reads,reads);
 assert.ok(await tray.cut(new T.Plane(new T.Vector3(1,0,0),-.05),true));
 watch.observe(tray.state);
 tray.rename(mark,"对照点");watch.observe(tray.state);
 assert.equal(tab().writes,3);
 const saved=readTab(tab)!;
 assert.equal(saved.file!.items.length,2);
 assert.equal(saved.file!.marks[0].caption,"对照点");
 const reloaded=followTab(tab);
 assert.ok(await fresh.add(new SpecimenDeck("pig-eye",db),true));
 assert.equal(reloaded.observe(fresh.state),"available");
 assert.equal(reloaded.owns(saved),false);
 fresh.mark(new T.Vector3(.22,0,.4),"新桌面");
 reloaded.observe(fresh.state);
 fresh.undo();reloaded.observe(fresh.state);
 fresh.redo();reloaded.observe(fresh.state);
 assert.equal(readTab(tab)!.raw,saved.raw);
 // A successful manual/file import cannot release the pending tab copy.
 await rebuild(fresh,db,sample(),"cpu",new AbortController().signal,()=>{});
 reloaded.observe(fresh.state);
 const before=fresh.state;
 const bad=structuredClone(saved.file!);
 bad.selected=999;
 await reloaded.recover(saved,async()=>{
  // Stage.recover catches a failed job and resolves without publishing.
  await assert.rejects(rebuild(fresh,db,bad,"cpu",new AbortController().signal,()=>{}));
 });
 assert.equal(reloaded.owns(saved),false);
 assert.equal(fresh.state,before);
 assert.equal(tab().writes,3);
 await reloaded.recover(saved,async()=>{
  await rebuild(fresh,db,saved.file!,"cpu",new AbortController().signal,()=>{});
  reloaded.observe(fresh.state);
  assert.equal(reloaded.owns(saved),false);
 });
 assert.equal(reloaded.owns(saved),true);
 assert.equal(fresh.state.marks[0].caption,"对照点");
 assert.equal(fresh.cuts,1);
 assert.equal(readTab(tab)!.raw,saved.raw);
 fresh.undo();reloaded.observe(fresh.state);
 assert.equal(fresh.state,before);
 assert.equal(readTab(tab)?.file?.items.length,1);
 fresh.redo();reloaded.observe(fresh.state);
 assert.equal(readTab(tab)?.file?.items.length,2);
 tab().full=true;
 fresh.erase();
 const previous=readTab(tab)!;
 assert.equal(reloaded.observe(fresh.state),"failed");
 assert.equal(readTab(tab)!.raw,previous.raw);
 tab().full=false;
 fresh.undo();reloaded.observe(fresh.state);
 assert.equal(reloaded.owns(previous),false);
 assert.equal(readTab(tab)!.raw,previous.raw);
 reloaded.save(previous,null);
 fresh.undo();reloaded.observe(fresh.state);
 assert.equal(tab().data.size,0);
});

test("only confirmed replacement or recovery can resume a protected tab",async t=>{
 const tab=store(),duplicate=store(),tray=new Tray();
 t.after(()=>tray.dispose());
 writeTab(readTab(tab)!,sample(),tab);
 const saved=readTab(tab)!;
 for(const [k,v] of tab().data)duplicate().data.set(k,v);
 const session=followTab(tab),copy=followTab(duplicate);
 assert.ok(await tray.add(new SpecimenDeck("pig-eye",db),true));
 assert.equal(session.observe(tray.state),"available");
 assert.equal(copy.observe(tray.state),"available");
 const id=tray.mark(new T.Vector3(.3,0,.76),"待替换");
 const edit=()=>{session.observe(tray.state);copy.observe(tray.state)};
 edit();
 tab().full=true;
 assert.throws(()=>session.save(saved,describe(tray.state,tabTitle)),/quota/);
 tab().full=false;
 tray.rename(id,"已确认");edit();
 assert.equal(readTab(tab)!.raw,saved.raw);
 session.save(saved,describe(tray.state,tabTitle));
 tray.rename(id,"继续更新");edit();
 assert.equal(readTab(tab)?.file?.marks[0].caption,"继续更新");
 assert.equal(readTab(duplicate)!.raw,saved.raw);
 assert.equal(duplicate().writes,0);
 // If another view changed this copy, even an old confirmation is stale.
 const active=readTab(tab)!;
 writeTab(active,{...sample(),date:12},tab);
 assert.throws(()=>session.save(active,describe(tray.state,tabTitle)),/changed/);
 tray.erase();
 assert.equal(session.observe(tray.state),"changed");
 tray.undo();session.observe(tray.state);
 assert.equal(readTab(tab)?.file?.date,12);
 // The stage can finish rebuilding after storage has changed or vanished.
 const next=readTab(tab)!;
 assert.equal(await session.recover(next,async()=>{
  await rebuild(tray,db,next.file!,"cpu",new AbortController().signal,()=>{});
  session.observe(tray.state);
  const external=sample();
  external.date=13;external.items[0].xy=[.25,0];
  writeTab(next,external,tab);
 }),"changed");
 tray.mark(new T.Vector3(.4,0,.62),"另一个实验");session.observe(tray.state);
 assert.equal(readTab(tab)?.file?.date,13);
});

test("tab data never consumes or clears the five manual slots, even with a shared mock store",()=>{
 const tab=store(),file=sample();
 for(const bin of readFiles(tab()))writeFile(tab(),bin,file);
 const originals=readFiles(tab());
 assert.equal(originals.length,5);
 assert.equal(readTab(tab)?.raw,null);
 const untrusted={...file,inputDevice:"omit",path:"omit",trajectory:[1,2,3]};
 writeTab(readTab(tab)!,untrusted,tab);
 assert.deepEqual(readTab(tab)?.file,file);
 assert.equal(tab().data.size,6);
 writeTab(readTab(tab)!,null,tab);
 assert.deepEqual(readFiles(tab()),originals);
 assert.equal(tab().data.size,5);
});

test("blocked or corrupt tab storage never replaces a saved copy or silently opts in",()=>{
 const denied=()=>{throw Error("unavailable")};
 assert.equal(readTab(denied),undefined);
 const tab=store(),file=sample(),empty=readTab(tab)!;
 tab().full=true;
 assert.throws(()=>writeTab(empty,file,tab));
 assert.equal(tab().data.size,0);
 tab().full=false;
 writeTab(empty,file,tab);
 const saved=readTab(tab)!;
 assert.throws(()=>writeTab(saved,{...file,selected:500},tab));
 assert.equal(readTab(tab)?.raw,saved.raw);
 const key=Array.from(tab().data.keys())[0];
 for(const raw of ["","{","null",saved.raw!.replace("pig-eye","unknown"),"x".repeat(512000)]){
  tab().data.set(key,raw);
  const corrupt=readTab(tab)!;
  assert.equal(corrupt.file,undefined);
  assert.throws(()=>writeTab(corrupt,file,tab),/damaged/);
  assert.throws(()=>writeTab(saved,null,tab),/changed/);
  assert.equal(tab().data.get(key),raw);
  writeTab(corrupt,null,tab);
  assert.equal(tab().data.size,0);
 }
});
