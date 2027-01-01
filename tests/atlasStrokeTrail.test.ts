import {test} from "node:test";
import assert from "node:assert/strict";
import {Vector2,Vector3} from "three";
import {StrokeTrail,followSurface} from "../app/atlas/porcine/strokeTrail";

const p=(x:number,y=0)=>new Vector2(x,y);
const hit=({x,y}:Vector2)=>({local:new Vector3(x,y,4+y*.025),node:x>30?2:1});
const eye=new Vector3(50,50,300);

test("throttled moves keep both turns of a U while jitter and straight drags use the old plane",()=>{
 const start=p(0),t=new StrokeTrail(start);
 for(let i=1;i<40;i++)t.record(p(i,.41*Math.sin(i*7)));
 assert.equal(t.trace(p(40)).bent,false);t.record(p(40));
 for(let i=1;i<=40;i++)t.record(p(40,i));
 for(let i=39;i>=0;i--)t.record(p(i,40));
 const trace=t.trace(p(0,40));
 assert.ok(trace.bent&&!trace.invalid);
 assert.equal(trace.points.length,4);
 const result=followSurface(trace.points,hit(start),eye,hit);
 assert.ok(result&&!result.edge&&result.tip.equals(p(0,40)));
 assert.ok(result.hits.every(h=>h.local.x>38||h.local.y<1||h.local.y>39));
 assert.ok(result.hits.some(h=>h.node===2));
});
test("release contributes the last turn and no unseen chord jumps across a real gap",()=>{
 const t=new StrokeTrail(p(0));t.record(p(40));
 const trace=t.trace(p(40,40));assert.ok(trace.bent);
 let maxY=0;
 const result=followSurface(trace.points,hit(p(0)),eye,q=>{
  maxY=Math.max(q.y,maxY);
  if(q.y>9&&q.y<18)return;
  return hit(q);
 });
 assert.ok(result?.edge&&result.tip.y>8.4&&result.tip.y<=9&&maxY<=13);
 const steep=followSurface(trace.points,hit(p(0)),eye,q=>{
  const h=hit(q);if(q.x>=30)h.local.z+=50;
  return h;
 });
 assert.ok(steep?.edge&&steep.tip.x>=29&&steep.tip.x<30);
});
test("backtracking, close endpoints, crossings and event caps never default to an ordinary straight slit",()=>{
 const t=new StrokeTrail(p(3));
 t.record(p(45));t.record(p(25));
 assert.ok(t.trace(p(9)).bent);
 const u=new StrokeTrail(p(0));u.record(p(0,35));u.record(p(6,35));
 const small=u.trace(p(6));assert.ok(small.bent&&small.extent>35&&!small.invalid);
 const x=new StrokeTrail(p(0));x.record(p(32,32));x.record(p(0,32));
 assert.equal(x.trace(p(32)).invalid,true);
 assert.equal(followSurface([p(0),p(5)],hit(p(0)),eye,hit),undefined);
 const over=new StrokeTrail(p(0));for(let j=1;j<1060;j++)over.record(p(j,j%2));
 assert.ok(over.trace(p(1080)).invalid);
});
