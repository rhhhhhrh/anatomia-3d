import {test} from "node:test";
import assert from "node:assert/strict";
import {auditFiles,type Audit} from "../app/atlas/offlineAudit";
const pack={size:4453,hash:"5f1abcee1ad42c45"};
const pkgs={a:pack,b:{...pack,hash:"77fea34cbcea58ba"}};
const gallery=Array.from({length:23},(_,i)=>"parts/test-"+i+".webp");

test("a local check reports damaged files in manifest order and bounds simultaneous reads",async()=>{
 const report:Audit[]=[];
 const {signal}=new AbortController();
 let images=0,peak=0;
 const result=await auditFiles(pkgs,gallery,signal,p=>report.push(p),async (url,init)=>{
  assert.equal(init.signal,signal);
  assert.equal(report[1].models,2);
  peak=Math.max(peak,++images);
  await new Promise(resolve=>setTimeout(resolve,2));
  images--;
  if(/test-(1|9)\.webp$/.test(url))throw Error("missing");
 },async(url,p,s)=>{
  assert.equal(s,signal);
  assert.ok(url.endsWith(".glb?v="+p.hash));
  if(p===pack)throw Error("truncated");
 });
 assert.ok(peak<=8&&peak>0);
 assert.equal(result.models,2);assert.equal(result.pictures,23);
 assert.equal(result.missing.length,3);
 assert.equal(result.missing[0],"models/"+pack.hash+".js");
 assert.ok(result.missing[1].endsWith("images/"+gallery[1]));
 assert.ok(result.missing[2].endsWith("images/"+gallery[9]));
 assert.equal(report[0].missing.length,1);
 assert.deepEqual(report.at(-1),result);
});

test("stopping an audit does not report additional missing files or continue reading",async()=>{
 const owner=new AbortController();
 let ticks=0;
 await assert.rejects(auditFiles(pkgs,gallery,owner.signal,()=>{ticks++},
  async()=>{throw Error("should not reach pictures")},async()=>{
   owner.abort();throw Error("unwound");
  }),{name:"AbortError"});
 assert.equal(ticks,0);
 const other=new AbortController();
 const read=async()=>{};
 await assert.rejects(auditFiles(pkgs,gallery,other.signal,p=>{
  if(p.pictures)other.abort();
  ticks++;
 },read,read),{name:"AbortError"});
 assert.equal(ticks,3);
 const good=await auditFiles(pkgs,gallery,new AbortController().signal,()=>{},read,read);
 assert.deepEqual(good,{models:2,pictures:23,missing:[]});
});
