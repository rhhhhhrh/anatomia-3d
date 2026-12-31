import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {assetRoot,Catalog} from "../app/atlas/catalog";
import {lessons} from "../app/atlas/learning";
import {progressKey} from "../app/atlas/studyRoute";
import {commitStudy,lastProgress,mergeStudy,packStudy,snapshotStudy,studyKey,unpackStudy,writeStudyNotes,type Study} from "../app/atlas/studyFile";

const db=new Catalog(JSON.parse(readFileSync("public"+assetRoot+"/index.json","utf8")));
const cursor={id:lessons[0].id,step:2};
const sample:Study={data:{saved:["heart","scaphoid-r"],completed:[lessons[0].id],
 entries:{heart:"左侧\n与右侧对照 📝","scaphoid-r":"手腕"}},progress:cursor};
const file=(text:string)=>new File([text],"学习记录.json");
function store(){
 const map=new Map<string,string>();
 return {map,writes:0,full:false,
  getItem(key:string){return map.get(key)??null},
  setItem(key:string,raw:string){if(this.full)throw Error("quota");this.writes++;map.set(key,raw)}
 };
}

test("course backup covers the live catalogue and contains only the learning fields",async()=>{
 const all:Study={data:{saved:db.all.map(p=>p.id),completed:lessons.map(l=>l.id),
  entries:Object.fromEntries(db.all.map(p=>[p.id,p.name]))},progress:cursor};
 const dirty={...all,input:"omit",bench:"omit",data:{...all.data,device:"omit",camera:"omit"},progress:{...cursor,history:["omit"]}};
 const raw=packStudy(db,dirty);
 assert.doesNotMatch(raw,/omit/);
 assert.deepEqual(await unpackStudy(db,file(raw)),all);
 assert.deepEqual(await unpackStudy(db,file(packStudy(db,sample))),sample);
});

test("preview is lossless and each conflicting note defaults to the current text",()=>{
 const storage=store(),current={id:lessons[1].id,step:0};
 storage.map.set(studyKey,JSON.stringify({saved:["heart","stomach"],completed:[current.id],
  entries:{heart:"当前记录","scaphoid-r":"本机手腕",stomach:"不会丢失"}}));
 storage.map.set(progressKey,JSON.stringify(current));
 const base=snapshotStudy(db,storage),before=structuredClone(base);
 const plan=mergeStudy(base,sample,new Set());
 assert.deepEqual(plan.conflicts,["heart","scaphoid-r"]);
 assert.deepEqual(plan.added,{saved:1,completed:1,entries:0});
 assert.deepEqual(plan.next.data.entries,base.data.entries);
 assert.deepEqual(plan.next.progress,current);
 assert.deepEqual(plan.next.data.saved,["heart","stomach","scaphoid-r"]);
 assert.deepEqual(plan.next.data.completed,[current.id,cursor.id]);
 const chosen=mergeStudy(base,sample,new Set(["heart"]));
 assert.deepEqual(chosen.next.data.entries,{heart:sample.data.entries.heart,"scaphoid-r":"本机手腕",stomach:"不会丢失"});
 assert.deepEqual(base,before);
 assert.equal(storage.writes,0);
 commitStudy(storage,base,chosen.next);
 assert.equal(storage.writes,1);
 assert.deepEqual(lastProgress(storage),current);
 const latest=snapshotStudy(db,storage);
 commitStudy(storage,latest,mergeStudy(latest,sample,new Set()).next);
 assert.equal(storage.writes,1);
});

test("a fresh offline folder restores everything atomically, then normal lessons take over",()=>{
 const storage=store(),base=snapshotStudy(db,storage);
 const {next}=mergeStudy(base,sample,new Set());
 storage.full=true;
 assert.throws(()=>commitStudy(storage,base,next),/quota/);
 assert.equal(storage.map.size,0);
 storage.full=false;
 commitStudy(storage,base,next);
 assert.equal(storage.writes,1);
 assert.deepEqual(snapshotStudy(db,storage).data,sample.data);
 assert.deepEqual(lastProgress(storage),cursor);
 writeStudyNotes(storage,{data:{...sample.data,saved:[]},progress:lastProgress(storage)});
 assert.deepEqual(lastProgress(storage),cursor);
 const current={id:lessons[2].id,step:0};
 storage.map.set(progressKey,JSON.stringify(current));
 assert.deepEqual(lastProgress(storage),current);
 writeStudyNotes(storage,{data:sample.data,progress:current});
 assert.deepEqual(JSON.parse(storage.getItem(studyKey)!),sample.data);
});

test("changes during file reading or after preview never apply stale replacement choices",async()=>{
 const storage=store(),pending=unpackStudy(db,file(packStudy(db,sample)));
 const saved=(text:string)=>JSON.stringify({saved:[],completed:[],entries:{heart:text}});
 storage.map.set(studyKey,saved("预览前更新"));
 const incoming=await pending,base=snapshotStudy(db,storage);
 assert.equal(base.data.entries.heart,"预览前更新");
 const next=mergeStudy(base,incoming,new Set(["heart"])).next;
 storage.map.set(studyKey,saved("预览后更新"));
 assert.throws(()=>commitStudy(storage,base,next),/changed/);
 const refreshed=snapshotStudy(db,storage);
 const retry=mergeStudy(refreshed,incoming,new Set()).next;
 assert.equal(retry.data.entries.heart,"预览后更新");
 storage.map.set(progressKey,JSON.stringify(cursor));
 assert.throws(()=>commitStudy(storage,refreshed,retry),/changed/);
 storage.map.delete(progressKey);storage.full=true;
 assert.throws(()=>commitStudy(storage,refreshed,retry),/quota/);
 assert.equal(storage.getItem(studyKey),saved("预览后更新"));
 assert.equal(storage.writes,0);
});

test("reject foreign, partial, oversized or invalid records before writing anything",async()=>{
 const valid=JSON.parse(packStudy(db,sample));
 for(const value of [null,[],{}, {...valid,format:"anatomia.bench/1"},{...valid,extra:1},
  {...valid,saved:["unknown"]},{...valid,saved:["heart","heart"]},{...valid,completed:["invalid"]},
  {...valid,entries:[]},{...valid,entries:{["__proto__"]:"x"}},{...valid,entries:{heart:123}},
  {...valid,entries:{heart:"x".repeat(3001)}},{...valid,progress:{...cursor,step:10000}},
  {...valid,progress:{...cursor,device:"extra"}}])await assert.rejects(unpackStudy(db,file(JSON.stringify(value))));
 await assert.rejects(unpackStudy(db,file("{")));
 await assert.rejects(unpackStudy(db,new File([new Uint8Array([255])],"bad.json")));
 let opened=false;
 await assert.rejects(unpackStudy(db,{size:13*1024*1024,arrayBuffer:async()=>{opened=true;return new ArrayBuffer(0)}}));
 assert.equal(opened,false);
 const storage=store();
 for(const raw of ["null","{",JSON.stringify({...sample.data,extra:{}})]){
  storage.map.set(studyKey,raw);
  assert.throws(()=>snapshotStudy(db,storage));
  assert.equal(storage.getItem(studyKey),raw);
 }
 assert.throws(()=>snapshotStudy(db,{...storage,getItem(){throw Error("denied")}}),/denied/);
 assert.equal(storage.writes,0);
});
