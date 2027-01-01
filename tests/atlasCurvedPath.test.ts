import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {curvedPath,curveFaceBounds,locateCurve,maxCurveSegments,restoreCurvedPath,type CurvedPath,type CurveSegment} from "../app/atlas/porcine/curvedPath";

const V=T.Vector3,up=new V(0,0,1),epsilon=1e-7;
const inside=(cell:T.Plane[],p:T.Vector3)=>cell.every(f=>f.distanceToPoint(p)>=-epsilon);
const near=(a:number,b:number,eps=epsilon)=>assert.ok(Math.abs(a-b)<eps,`${a} vs ${b}`);
function shape(kind:"S"|"U",count=12){
 return Array.from({length:count+1},(_,i)=>{
  const u=i/count,a=3.6*(u-.5);
  const x=kind==="S"?90*(u-.5):31*Math.sin(a);
  const y=kind==="S"?13*Math.sin(Math.PI*u*2):31*Math.cos(a);
  return new V(x,y,29-.002*x*x-.003*y*y+.45*Math.sin(11*u));
 });
}
const eye=(p:T.Vector3[])=>p.reduce((v,q)=>v.add(q),new V()).divideScalar(p.length).addScaledVector(up,500);
const form=(p:T.Vector3[],r=11,w=8)=>curvedPath(p,eye(p),()=>-40,r,w);
const planes=(p:CurvedPath)=>p.cells.map(c=>c.map(f=>[...f.normal.toArray(),f.constant]));

test("one swept volume, exactly shared sections, finite tips and no remote intersections",()=>{
 let checks=0;
 for(const kind of ["S","U"] as const)for(const width of [3,9,24])for(const depth of [2,11]){
  const path=form(shape(kind),depth,width);
  assert.ok(path);
  const {segments,cells,normal,half,length}=path;
  assert.equal(segments.length,12);
  for(const [i,s] of segments.entries()){
   assert.equal(cells[i],s.cell);assert.equal(s.cell.length,7);
   for(const f of s.cell){near(f.normal.length(),1);assert.ok(Number.isFinite(f.constant))}
   for(const t of [.02,.25,.5,.75,.98]){
    const p=s.a.clone().lerp(s.b,t);
    const q=new V();
    assert.equal(locateCurve(path,p,q),i);
    near(q.x,(s.start+t*s.length)/length);near(q.y,0);near(q.z,0);
    assert.deepEqual(cells.map((c,j)=>inside(c,p)?j:-1).filter(j=>j>=0),[i]);
    assert.ok(inside(s.cell,p.clone().addScaledVector(normal,-.999*path.depth)));
    assert.ok(!inside(s.cell,p.clone().addScaledVector(normal,-1.001*path.depth)));
   }
   if(!i)continue;
   const last=segments[i-1],miter=s.cell[0];
   assert.ok(last.cell[1].clone().negate().equals(miter));
   const cross=new V().crossVectors(normal,miter.normal).normalize();
   const scale=1/cross.dot(s.side);
   for(const dive of [-.03,.001,.12,.27,.5,.8,.98,1.02])for(const fraction of [-1.05,-.99,-.4,0,.4,.99,1.05]){
    const y=half*fraction*(1-.71*Math.max(0,dive)),z=-dive*path.depth;
    const point=s.a.clone().addScaledVector(cross,scale*y)
     .addScaledVector(normal,z-scale*y*cross.dot(s.vertical));
    const expected=Math.abs(fraction)<1&&dive<1;
    near(miter.distanceToPoint(point),0);
    for(const seg of [last,s]){
     const q=point.clone().sub(seg.a);
     near(q.dot(seg.side),y);near(q.dot(seg.vertical),z);
     assert.equal(inside(seg.cell,point),expected);checks++;
    }
    if(expected){
     const local=new V();locateCurve(path,point,local);
     near(local.x,s.start/length);near(local.y,y);near(local.z,z);
     assert.deepEqual(cells.map((c,j)=>inside(c,point)?j:-1).filter(j=>j>=0),[i-1,i]);
    }
   }
  }
  for(const s of [segments[0],segments.at(-1)!]){
   const start=s===segments[0],sign=start?-1:1;
   const tip=start?s.a:s.b;
   assert.ok(!inside(s.cell,tip.clone().addScaledVector(s.along,sign*.01)));
   for(const k of [-1,1])assert.ok(!inside(s.cell,tip.clone().addScaledVector(s.side,k*.01*half)));
   const q=new V();locateCurve(path,tip.clone().addScaledVector(s.along,sign*.01),q);
   assert.ok(start?q.x<0:q.x>1);
  }
 }
 assert.equal(checks,14784);
});

test("the inside of a U remains intact, including after rigid rotation and reversal",()=>{
 const p=shape("U"),q=new T.Quaternion().setFromEuler(new T.Euler(.69,-.93,.537));
 const delta=new V(27.74,46.2,-17.9),move=(v:T.Vector3)=>v.clone().applyQuaternion(q).add(delta);
 const normal=up.clone().applyQuaternion(q);
 const plain=form(p),reverse=form(p.slice().reverse()),oblique=curvedPath(p.map(move),move(eye(p)),
  n=>{near(n.dot(normal),1);return -40+n.dot(delta)},11,8);
 assert.ok(plain&&reverse&&oblique);
 const hole=p[0].clone().lerp(p.at(-1)!,.5);
 assert.ok(!plain.cells.some(c=>inside(c,hole)));
 for(const path of [reverse,oblique]){near(path.half,plain.half);near(path.depth,plain.depth)}
 for(const [i,s] of plain.segments.entries()){
  const im:CurveSegment=oblique.segments[i],back:CurveSegment=reverse.segments.at(-i-1)!;
  for(const x of [.02,.25,.55,.98])for(const y of [-1.05,-.5,0,.5,1.05])for(const z of [-.5,.2]){
   const v=s.a.clone().lerp(s.b,x).addScaledVector(s.side,y*plain.half).addScaledVector(up,z*plain.depth);
   const hit=inside(s.cell,v);
   assert.equal(inside(im.cell,move(v)),hit);
   assert.equal(inside(back.cell,v),hit);
  }
 }
});

test("tight bends limit a single common width and unsafe traces are rejected",()=>{
 const tight=[new V(-9,0,0),new V(0,0,0),new V(0,1,0),new V(-9,1,0)];
 const path=form(tight,10,24);
 assert.ok(path&&path.half<.5&&path.half>.1);
 const crossing=[new V(-2,-2,0),new V(2,2,0),new V(-2,2,0),new V(2,-2,0)];
 for(const p of [crossing,[new V(),new V(1,0,0),new V()], [new V(),new V(0,0,1),new V(1,0,1)],
  [new V(),new V(1,0,0),new V(1.02,0,8)], [new V(),new V(1,0,0)], [new V(),new V(),new V()]]){
  assert.equal(form(p),undefined);
 }
 const p=shape("S");
 assert.equal(form(p,NaN),undefined);assert.equal(form(p,3,Infinity),undefined);
 assert.equal(curvedPath(p,eye(p),()=>Infinity,5,6),undefined);
 assert.equal(curvedPath(p,eye(p),()=>1000,5,6),undefined);
 assert.equal(form(shape("S",1024)),undefined);
});

test("dense traces are bounded, end contacts are retained, and 100% clears the far datum",()=>{
 for(const k of ["U","S"] as const){
  const p=shape(k,320),path=form(p,100,8);
  assert.ok(path);
  assert.ok(path.segments.length<=maxCurveSegments);
  assert.ok(path.nodes[0].equals(p[0])&&path.nodes.at(-1)!.equals(p.at(-1)!));
  assert.ok(path.nodes.every(q=>p.some(r=>q.equals(r))));
  for(const s of path.segments)for(const k0 of [0,1]){
   const v=k0?s.b:s.a;
   const side=new V().crossVectors(path.normal,s.cell[k0].normal).normalize();
   for(const sign of [1,-1]){
    const a=v.clone().addScaledVector(side,sign*path.half/Math.abs(s.side.dot(side)));
    a.addScaledVector(path.normal,-40-path.normal.dot(a));
    assert.ok(s.cell[6].distanceToPoint(a)>0);
   }
  }
 }
});

test("only the internal partition of an exposed cap receives the Float32 coverage guard",()=>{
 const path=form(shape("U"));
 assert.ok(path);
 const before=planes(path);
 for(const [i,cell] of path.cells.entries()){
  for(const index of [0,1,7])assert.throws(()=>curveFaceBounds(path,i,index),RangeError);
  for(let j=2;j<cell.length;j++){
   const bare=curveFaceBounds(path,i,j,false),bounds=curveFaceBounds(path,i,j);
   assert.deepEqual(bare,cell.filter((_,k)=>k!==j));
   for(const [k,plane] of bounds.entries()){
    assert.ok(plane.normal.equals(bare[k].normal));
    const extra=plane.constant-bare[k].constant;
    if(k===0&&i>0||k===1&&i<path.cells.length-1)assert.ok(extra>0&&extra<.000101*path.half);
    else assert.equal(extra,0);
   }
  }
 }
 assert.deepEqual(planes(path),before);
});

test("the compact recipe is deterministic, validates imports, and owns its coordinates",()=>{
 const p=shape("S"),path=form(p,13,6);
 assert.ok(path);
 const saved=JSON.stringify(path.recipe),raw=JSON.parse(saved);
 const again=restoreCurvedPath(raw);assert.ok(again);
 assert.deepEqual(planes(path),planes(again));assert.equal(JSON.stringify(again.recipe),saved);
 p[0].x+=5;raw[4][0][0]+=12;
 assert.deepEqual(path.nodes,again.nodes);
 assert.equal(JSON.stringify(path.recipe),saved);
 const [ver,n,h,d,points]=path.recipe;
 for(const bad of [null,{},[],[2,n,h,d,points],[ver,[1,0,1],h,d,points],[ver,n,Infinity,d,points],
  [ver,n,h,-1,points],[ver,n,h,d,[points[0],points[1]]],[ver,n,h,d,[...points,...points]],
  [ver,n,h,d,[points[0],points[0],points[2]]],[ver,n,h,d,[points[0],[0,NaN,1],points[2]]],
  [ver,n,1000,d,points],[ver,n,h,d,points,"extra"]]){
  assert.equal(restoreCurvedPath(bad),undefined);
 }
});
