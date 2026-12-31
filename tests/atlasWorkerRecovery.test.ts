import test,{type TestContext} from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import type {Part} from "../app/atlas/catalog";
import {Closeups} from "../app/atlas/closeup";
import {SoftwarePool} from "../app/atlas/softwarePool";
import type {View} from "../app/atlas/softwareRaster";
import type {Look} from "../app/atlas/softwareLight";
import type {MeshPacket} from "../app/atlas/meshPacket";

function harness(t:TestContext){
 let now=0;
 t.mock.method(performance,"now",()=>now);
 t.mock.timers.enable({apis:["setTimeout"]});
 const workers:Stub[]=[];
 class Stub{
  stopped=false;
  packet?:{mesh?:MeshPacket;id?:number};
  onmessage?:(e:{data:unknown})=>void;
  constructor(){workers.push(this)}
  postMessage(packet:Stub["packet"]){this.packet=packet}
  terminate(){this.stopped=true}
 }
 for(const [key,value] of [["Worker",Stub],["navigator",{hardwareConcurrency:1}]] as const){
  const saved=Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{value,configurable:true});
  t.after(()=>{
   if(saved)Object.defineProperty(globalThis,key,saved);
   else Reflect.deleteProperty(globalThis,key);
  });
 }
 return {workers,advance:(ms:number)=>{now+=ms;t.mock.timers.tick(ms)}};
}

test("a delayed closeup can refine the same mesh on a later visit without an idle retry loop",t=>{
 const {workers,advance}=harness(t);
 const source=new T.PlaneGeometry(1,1),mesh=new T.Mesh(source,new T.MeshBasicMaterial());
 const part={id:"scaphoid-r",system:"bone",size:[1,1,1]} as Part;
 const view={selected:part.id,software:false,overview:false,show:true};
 const queue=new Closeups(()=>paint());
 function paint(){queue.restore();return queue.update([{mesh,source,part}],view)}
 try{
  assert.equal(paint().pending,1);
  advance(12001);
  assert.ok(workers[0].stopped);
  assert.equal(paint().pending,0);
  assert.equal(mesh.geometry,source);
  advance(25*3600000);
  assert.equal(workers.length,1);
  assert.equal(paint().pending,1,"a timeout must not disable all later closeups");
  assert.equal(workers.length,2);
  workers[0].onmessage?.({data:workers[0].packet?.mesh});
  assert.equal(mesh.geometry,source);
  workers[1].onmessage?.({data:workers[1].packet?.mesh});
  assert.notEqual(mesh.geometry,source);
  queue.release();
  assert.equal(mesh.geometry,source);
 }finally{
  queue.dispose();source.dispose();mesh.material.dispose();
 }
 advance(25*3600000);
 assert.ok(workers.every(w=>w.stopped));
 assert.equal(workers.length,2);
});

test("a software band timeout falls back immediately and retries only on a fresh later frame",t=>{
 const {workers,advance}=harness(t);
 const pool=new SoftwarePool(),width=480,height=480;
 const image={width,height,data:new Uint8ClampedArray(width*height*4)} as ImageData;
 const view={width,height,surfaces:[]} as unknown as View;
 const done:string[]=[];
 const send=(resolve=false)=>pool.draw(view,{} as Look,image,resolve,()=>done.push("paint"),()=>done.push("fallback"));
 try{
  assert.equal(send(),true);
  advance(9001);
  assert.deepEqual(done,["fallback"]);
  assert.equal(pool.count,0);
  assert.equal(send(),false);
  advance(25*3600000);
  assert.equal(send(true),false);
  assert.equal(workers.length,1);
  assert.equal(send(),true,"a timeout must not disable all later parallel frames");
  const latest=workers[1];
  latest.onmessage?.({data:{id:latest.packet?.id,data:new Uint8ClampedArray(image.data.length)}});
  assert.deepEqual(done,["fallback","paint"]);
  advance(8001);
  assert.equal(pool.count,0);
  assert.ok(workers.every(w=>w.stopped));
 }finally{pool.release()}
});
