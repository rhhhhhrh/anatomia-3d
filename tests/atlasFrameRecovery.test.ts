import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {Catalog,removePart,sectionById,toggleLayer} from "../app/atlas/catalog";
import {ModelQueue} from "../app/atlas/bundles";

const db=new Catalog(JSON.parse(readFileSync("public/assets/atlas/study/index.json","utf8")));
test("removing the last fitted layer reframes the remaining structure and resets old slicing",()=>{
 const left=db.preset("eye");
 const two=toggleLayer(left,sectionById("urinary"),db);
 assert.equal(two.cameraId,left.cameraId);
 const urinary=toggleLayer({...two,clip:{axis:"x",value:.42,reverse:true}},sectionById("eye"),db);
 assert.equal(urinary.cameraId,two.cameraId+1);
 assert.equal(urinary.clip,null);
 assert.deepEqual(urinary.fitting,urinary.ids);
 assert.ok(urinary.ids.every(id=>db.byId.get(id)?.system==="urinary"));
 const zoom=db.jump("lens-l",two);
 const untouched=removePart(zoom,"iris-l");
 assert.equal(untouched.cameraId,zoom.cameraId);
 const rest=removePart(untouched,"lens-l");
 assert.equal(rest.cameraId,zoom.cameraId+1);
 assert.deepEqual(rest.ids,rest.fitting);
});
test("one three-file budget per viewport survives repeated subject changes",async()=>{
 const waits=new Map<string,(fail?:boolean)=>void>();
 const start:string[]=[],failures:string[]=[],progress:number[][]=[];
 const queue=new ModelQueue(async file=>{
    start.push(file);
    await new Promise<void>((resolve,reject)=>waits.set(file,fail=>fail?reject(new Error(file)):resolve()));
 },(left,total)=>progress.push([left,total]),file=>failures.push(file));
 const settle=async(file:string,fail=false)=>{
    waits.get(file)!(fail);
    await new Promise(r=>setImmediate(r));
 };
 queue.replace(["a","b","c","d","e"]);
 queue.replace(["b","f","g","j"]);
 queue.replace(["b","f","h","i"]);
 assert.deepEqual(start,["a","b","c"]);
 assert.equal(queue.needs("a"),false);
 await settle("a",true);
 assert.deepEqual(start,["a","b","c","f"]);
 await settle("c");
 assert.deepEqual(start,["a","b","c","f","h"]);
 assert.deepEqual(progress,[[5,5],[4,4],[4,4]]);
 await settle("b");
 assert.deepEqual(start,["a","b","c","f","h","i"]);
 await settle("i",true);
 await settle("h");
 await settle("f");
 assert.deepEqual(failures,["i"]);
 assert.deepEqual(progress.slice(3),[[3,4],[2,4],[1,4],[0,4]]);
 queue.replace(["k","l","m","n"]);
 queue.clear();
 await settle("l");await settle("k",true);await settle("m");
 assert.ok(!start.includes("n"));
 assert.deepEqual(failures,["i"]);
 assert.deepEqual(progress.at(-1),[4,4]);
});
