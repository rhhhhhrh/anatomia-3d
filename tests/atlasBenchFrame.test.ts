import assert from "node:assert/strict";
import test from "node:test";
import {BenchFrame} from "../app/atlas/porcine/BenchFrame";

function clock(draw:(time:number)=>void){
 const pending=new Map<number,FrameRequestCallback>();
 let id=0;
 const frames=new BenchFrame(draw,fn=>{pending.set(id,fn);return id++},key=>pending.delete(key));
 function tick(time:number){
  const handles=[...pending.keys()];
  for(const k of handles){const fn=pending.get(k);pending.delete(k);fn?.(time)}
 }
 return {frames,pending,tick};
}
test("render the latest pointer sample in its first frame and coalesce redraws",()=>{
 let count=0;
 const steps:string[]=[];
 const {frames,pending,tick}=clock(now=>steps.push("draw"+now));
 frames.sample(()=>steps.push("stale"));
 frames.sample(()=>{steps.push("hit");frames.paint();frames.paint()});
 assert.equal(pending.size,1);tick(16);assert.deepEqual(steps,["hit","draw16"]);
 assert.equal(pending.size,0);
 frames.paint();frames.sample(()=>{count++;frames.paint()});tick(33);
 assert.equal(count,1);assert.deepEqual(steps,["hit","draw16","draw33"]);
 // Hover-only captions need no 3D redraw.
 frames.sample(()=>steps.push("label"));tick(50);
 assert.equal(steps.at(-1),"label");assert.equal(pending.size,0);
});
test("reentrant samples, continuous motion and disposal respect the frame boundary",()=>{
 const draws:number[]=[];
 const {frames,pending,tick}=clock(t=>{draws.push(t);if(t<25)frames.paint()});
 frames.sample(()=>{frames.paint();frames.sample(()=>{draws.push(0);frames.paint()})});
 tick(10);assert.deepEqual(draws,[10]);assert.equal(pending.size,1);
 tick(20);assert.deepEqual(draws,[10,0,20]);assert.equal(pending.size,1);
 tick(30);assert.deepEqual(draws,[10,0,20,30]);assert.equal(pending.size,0);
 frames.sample(()=>frames.dispose());frames.paint();tick(40);
 frames.paint();frames.sample(()=>draws.push(-1));assert.equal(pending.size,0);
 assert.deepEqual(draws,[10,0,20,30]);
 const idle=clock(()=>assert.fail("disposed stage painted"));
 idle.frames.paint();idle.frames.dispose();assert.equal(idle.pending.size,0);
});
