import assert from "node:assert/strict";
import {after,test} from "node:test";
import * as T from "three";
import {EyeVolume} from "../app/atlas/porcine/EyeVolume";
import {bisect,type Surface} from "../app/atlas/porcine/serialSection";
import {closedSurface} from "../app/atlas/sectionGeometry";

const eye=new EyeVolume();
after(()=>eye.dispose());
const plane=(x:number,y:number,z:number,d=0)=>new T.Plane(new T.Vector3(x,y,z).normalize(),-d);
function checkPairs(p:T.Plane,expected:string[]){
 const {positive,negative}=eye.faces(p);
 try{
   assert.deepEqual(positive.map(s=>s.id),negative.map(s=>s.id));
   for(const id of expected)assert.ok(positive.some(s=>s.id===id),"missing "+id);
   for(const [i,a] of positive.entries()){
     const b=negative[i];
     assert.ok(a.face&&!a.primary&&a.label&&a.region);
     assert.equal(a.material,b.material);
     assert.notEqual(a.geometry,b.geometry);
     assert.ok(a.geometry.index!.count>0);
     for(const key of ["position","uv","color"]){
       const source=a.geometry.attributes[key],other=b.geometry.attributes[key];
       assert.ok(source&&other&&source.array.every(Number.isFinite));
       assert.notEqual(source.array.buffer,other.array.buffer);
       assert.deepEqual(source.array,other.array);
     }
     const {position,normal}=a.geometry.attributes;
     const q=new T.Vector3();
     for(let i=0;i<position.count;i++){
       assert.ok(Math.abs(p.distanceToPoint(q.fromBufferAttribute(position,i)))<2e-6);
       assert.ok(q.fromBufferAttribute(normal,i).dot(p.normal)<-.999);
       assert.ok(q.fromBufferAttribute(b.geometry.attributes.normal,i).dot(p.normal)>.999);
     }
   }
 }finally{
   for(const s of [...positive,...negative])s.geometry.dispose();
 }
}

test("optical axes and oblique sections give registered, individually labelled tissue on both sides",()=>{
 assert.ok(closedSurface(eye.shape));
 assert.ok(!eye.base.some(s=>s.material.name==="sclera-cut"));
 const media=["cornea","sclera","choroid","gel","iris","lens"];
 checkPairs(plane(1,0,0),media);
 checkPairs(plane(0,1,0),[...media,"nerve"]);
 checkPairs(plane(0,0,1),["sclera","choroid","gel"]);
 checkPairs(plane(1,1,1),["nerve","lens","gel","sclera","choroid","muscle","fat"]);
 assert.deepEqual(eye.faces(plane(0,0,1,1.5)),{positive:[],negative:[]});
});

test("a corneal slice is transparent and contains neither sclera nor a dark ring across the dome",()=>{
 for(const z of [.85,.92,.995]){
   const {positive,negative}=eye.faces(plane(0,0,1,z));
   assert.deepEqual(positive.map(s=>s.id),["cornea"]);
   const face=positive[0];
   assert.ok(face.material.transparent&&!face.material.depthWrite);
   assert.ok(face.material.opacity>0&&face.material.opacity<1);
   const mesh=new T.Mesh(face.geometry,face.material);
   const ray=new T.Raycaster(new T.Vector3(0,0,1.5),new T.Vector3(0,0,-1));
   assert.equal(ray.intersectObject(mesh).length>0,z>.94*1.044);
   for(const s of [...positive,...negative])s.geometry.dispose();
 }
 const lens=eye.base.find(s=>s.id==="lens")!.material as T.MeshPhysicalMaterial;
 eye.prepare("cpu");eye.setOpen(false);
 const dark=lens.color.clone();
 assert.ok(lens.transparent&&!lens.depthWrite&&lens.transmission===0&&lens.opacity<1);
 eye.prepare("gpu");eye.setOpen(true);
 assert.ok(lens.transmission>0&&!dark.equals(lens.color));
 eye.prepare("cpu");eye.setOpen(false);
 assert.equal(lens.transmission,0);assert.ok(dark.equals(lens.color));
});

test("a plane cutting the folded iris preserves the pupil aperture",()=>{
 const {positive,negative}=eye.faces(plane(0,0,1,.694));
 const face=positive.find(s=>s.id==="iris")!;
 const mesh=new T.Mesh(face.geometry,face.material);
 const ray=new T.Raycaster(new T.Vector3(0,0,1.5),new T.Vector3(0,0,-1));
 assert.equal(ray.intersectObject(mesh).length,0);
 // Probe off the UV seam and compare the result with both folded sheets.
 // At the outer sample the whole iris lies behind this particular plane.
 const sheets=eye.base.filter(s=>s.id==="iris").map(s=>new T.Mesh(s.geometry,s.material));
 for(const x of [.21,.35,.47,.56]){
   ray.ray.origin.set(x,.013,1.5);
   const hits=ray.intersectObjects(sheets);
   assert.equal(hits.length,2);
   const inside=hits[0].point.z>.694&&hits[1].point.z<.694;
   assert.equal(inside,x!==.56);
   assert.equal(ray.intersectObject(mesh).length>0,inside);
 }
 for(const s of [...positive,...negative])s.geometry.dispose();
});

test("oblique slices near the optic nerve bend and the folded muscle insertion stay closed",()=>{
 // Deterministic grazing cases that previously caught a folded root.
 for(const i of [13,17,2,16]){
   const n=new T.Vector3().setFromSphericalCoords(1,Math.acos(1-2*(i+.5)/52),i*2.39996323);
   checkPairs(new T.Plane(n,-.915*Math.sin(i*2.2829)),[i===13||i===17?"nerve":"muscle"]);
 }
});

test("three successive local planes trim the old and new faces without moving the intact source",()=>{
 let current:Surface[]=eye.base;
 const limits:T.Plane[]=[];
 const original=eye.base[0].geometry.attributes.position.array.slice();
 for(const p of [plane(1,0,0),plane(.23,.7,.18,-.03),plane(.11,.3,.94,.093)]){
   const full=eye.faces(p),result=bisect(current,limits,p,full.positive,full.negative);
   for(const s of [...full.positive,...full.negative])s.geometry.dispose();
   assert.ok(result);
   for(const [pieces,side] of [[result.positive,p],[result.negative,p.clone().negate()]] as const){
     assert.ok(pieces.some(s=>s.face)&&pieces.some(s=>s.primary));
     const q=new T.Vector3();
     for(const s of pieces){
       assert.ok(s.geometry.attributes.position.count>0);
       if(s.face)assert.ok(s.geometry.attributes.color&&s.geometry.attributes.uv);
       const pos=s.geometry.attributes.position;
       for(let i=0;i<pos.count;i++){
         q.fromBufferAttribute(pos,i);
         assert.ok(side.distanceToPoint(q)>-1e-6);
         for(const limit of limits)assert.ok(limit.distanceToPoint(q)>-1e-6);
       }
     }
   }
   if(current!==eye.base)for(const s of current)s.geometry.dispose();
   for(const s of result.negative)s.geometry.dispose();
   current=result.positive;limits.push(p);
 }
 assert.ok(current.filter(s=>s.face&&s.id==="sclera").length===3);
 for(const s of current)s.geometry.dispose();
 assert.deepEqual(eye.base[0].geometry.attributes.position.array,original);
});

test("the orbital bed uses ninety-five independent seamless solids for both display and cutting",()=>{
 const fat=eye.base.find(s=>s.id==="fat")!.geometry;
 const {count,indices}=fat.userData.island,idx=fat.index!;
 const {position:p,normal:n,color:c}=fat.attributes;
 assert.equal(p.count,count*95);assert.equal(idx.count,indices*95);
 assert.equal(c.count,p.count);assert.equal(n.count,p.count);
 // A closed sphere has two uses for each edge (opposite winding) and
 // the pole is just another shared vertex. No UV seam can open in a cut.
 for(let k=0;k<95;k++){
  const a=k*count;
  const edges=new Set<number>();
  for(let j=k*indices;j<(k+1)*indices;j+=3){
   for(let t=0;t<3;t++){
    const b=idx.getX(j+t)-a,d=idx.getX(j+(t+1)%3)-a;
    assert.ok(b>=0&&d>=0&&b<count&&d<count&&b!==d);
    const code=count*b+d;
    assert.ok(!edges.has(code));edges.add(code);
   }
  }
  for(const code of edges)assert.ok(edges.has((code%count)*count+Math.floor(code/count)));
  assert.equal(count-edges.size/2+indices/3,2);
  for(let i=a;i<a+count;i++){
   assert.ok(Math.abs(Math.hypot(n.getX(i),n.getY(i),n.getZ(i))-1)<.00001);
   const r=Math.hypot(p.getX(i),p.getY(i)/.965,p.getZ(i)/.953);
   assert.ok(r>.99699&&r<1.18);
  }
 }
});
