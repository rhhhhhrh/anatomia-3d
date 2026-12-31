import test from "node:test";
import assert from "node:assert/strict";
import {packBench,unpackBench} from "../app/atlas/porcine/portableBench";
import type {BenchFile} from "../app/atlas/porcine/benchFiles";

function eye():BenchFile{
 return {version:1,title:"眼球 · 对照一",date:123456789,selected:2,
  sources:[{id:"pig-eye",root:{planes:[[1,0,0,.08]],positive:1,negative:2}}],
  items:[{uid:1,xy:[0,0],attitude:[0,0,0,1],dish:0},{uid:2,xy:[2,0],attitude:[0,1,0,0],dish:0}],
  marks:[{uid:1,body:2,caption:"观察点",local:[-.2,.1,.52]}]};
}
const file=(source:string)=>new Blob([source]);
test("file backup preserves the current cuts, orientation and captions without unrelated properties",async()=>{
 const expected=eye();
 const input={...eye(),otherSession:"excluded"};
 Object.assign(input.marks[0],{extra:"excluded"});
 const text=packBench(input);
 assert.ok(!text.includes("excluded"));
 assert.deepEqual(await unpackBench(file(text)),expected);
 assert.deepEqual(await unpackBench(file(text.replace('"bench":','"other":"ignored","bench":'))),expected);
});
test("mounted animal membership and part labels survive the transfer",async()=>{
 const specimen=eye();
 specimen.sources=[{id:"frog",parts:["frog-wall"],set:3,root:specimen.sources[0].root}];
 specimen.marks[0].part="frog-wall";
 assert.deepEqual(await unpackBench(file(packBench(specimen))),specimen);
});
test("reject an invalid, truncated, oversized, or foreign record without modifying browser slots",async()=>{
 let opened=false;
 await assert.rejects(unpackBench({size:3000000,text:async()=>{opened=true;return ""}}));
 assert.ok(!opened);
 const text=packBench(eye());
 for(const invalid of ["{",text.slice(0,-1),"null",text.replace("anatomia.bench/1","another.format"),
   text.replace("pig-eye","unknown-part"),text.replace('"selected":2','"selected":77'),
   text.replace("[1,0,0,0.08]","[0,0,0,0]"),text+" ".repeat(512000)])
  await assert.rejects(unpackBench(file(invalid)));
});
