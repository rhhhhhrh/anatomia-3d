import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {curvedFrame} from "../app/atlas/porcine/cutEdge";
import {restoreCurvedPath,type CurvedPath} from "../app/atlas/porcine/curvedPath";
import {SlitField} from "../app/atlas/porcine/slitField";
import {stretchPatch} from "../app/atlas/porcine/slitPatch";
import {latestIncision,MarginGrip,SlitStretch} from "../app/atlas/porcine/SlitStretch";
import type {Fragment,Partition} from "../app/atlas/porcine/Tray";

const V=T.Vector3,Z=new V(0,0,1);
function near(a:number,b:number,eps=1e-7){assert.ok(Math.abs(a-b)<eps,`${a} vs ${b}`)}
function same(a:T.Vector3,b:T.Vector3,eps=1e-7){near(a.distanceTo(b),0,eps)}
function form(kind:"S"|"U"|"tight",incline=false,depth=9){
 const nodes=kind==="tight"?[[0,35,0],[0,0,0],[7,0,0],[7,35,0]].map(p=>new V(...p)):
  Array.from({length:13},(_,i)=>{
   const t=i/12,theta=(t-.5)*3.6;
   const x=kind==="S"?90*(t-.5):30*Math.sin(theta),y=kind==="S"?11*Math.sin(2*Math.PI*t):30*Math.cos(theta);
   return new V(x,y,incline?-.0017*x*x+.005*y*y+.3*Math.sin(10*t):0);
  });
 const rot=new T.Quaternion().setFromAxisAngle(new V(.1,.4,.37).normalize(),incline?.92:0);
 const path=restoreCurvedPath([1,Z.clone().applyQuaternion(rot).toArray(),kind==="tight"?.78:1.8,depth,
   nodes.map(p=>p.applyQuaternion(rot).toArray())]);
 assert.ok(path);return path;
}
// Exact physical point for one (arc, transverse distance, height) triple.
function rest(c:CurvedPath,i:number,u:number,v:number,z=1){
 const s=c.segments[i],a=-s.cell[0].normal.dot(s.side)/s.entryCos,b=s.cell[1].normal.dot(s.side)/s.exitCos;
 const m=s.side.clone().addScaledVector(s.along,a+(b-a)*u).multiplyScalar(v);
 return s.a.clone().lerp(s.b,u).add(m).addScaledVector(c.normal,(z-1)*c.depth-s.vertical.dot(m));
}

test("the two incident charts share the full deformed mitre, and arc labels survive reversal and reload",()=>{
 for(const kind of ["S","U","tight"] as const){
  const c=form(kind,true),f=new SlitField(curvedFrame(c),undefined,true);
  const saved=JSON.stringify(c.recipe),reload=restoreCurvedPath(JSON.parse(saved))!;
  const backwards=restoreCurvedPath([...c.recipe.slice(0,4),[...c.recipe[4]].reverse()])!;
  const restored=new SlitField(curvedFrame(reload),undefined,true);
  const reversed=new SlitField(curvedFrame(backwards),undefined,true);
  for(const end of [c.nodes[0],c.nodes.at(-1)!])same(f.point(end,1),end);
  for(let i=1;i<c.segments.length;i++)for(const side of [-1,1])for(const z of [0,.38,1,1.33]){
   const v=side*c.half,p=rest(c,i,0,v,z),q=rest(c,i-1,1,v,z);
   same(p,q);
   for(const alpha of [0,.35,1]){
    const moved=f.point(p,alpha);
    same(moved,f.point(q,alpha));same(moved,restored.point(p,alpha));same(moved,reversed.point(p,alpha));
    same(moved,f.point(rest(c,i-1,1-1e-9,v,z),alpha),1e-6);
    same(moved,f.point(rest(c,i,1e-9,v,z),alpha),1e-6);
    if(!alpha||!z)same(moved,p);
    else{
     assert.ok(moved.distanceTo(p)>0);
     near(c.segments[i].cell[0].distanceToPoint(moved),0);
     near(f.local(moved,new V()).y,2*c.segments[i].start/c.length-1);
    }
   }
  }
  assert.equal(JSON.stringify(c.recipe),saved);
 }
});

test("polynomial normals match physical derivatives and local volumes stay positive through the slider",()=>{
 const n=new V(.23,-.13,.97).normalize(),tangent=n.clone().cross(Z).normalize();
 let checks=0;
 for(const kind of ["S","U","tight"] as const)for(const depth of [.7,9,60]){
  const c=form(kind,true,depth),frame=curvedFrame(c);
  for(const grip of [undefined,{side:-1 as const,t:.26}]){
   const f=new SlitField(frame,grip,true);
   for(let i=0;i<c.segments.length;i++)for(const v of [-.85,-.23,.12,.96,2,6])for(const z of [.07,.62,1.04,2.1]){
    const p=rest(c,i,.43,v*c.half,z),q=f.local(p,new V());
    if(!f.sample(q.x,q.y,q.z,n))continue;
    for(const alpha of [.35,1]){
     const normal=n.clone().addScaledVector(f.linear,alpha).addScaledVector(f.quadratic,alpha**2).normalize();
     function diff(axis:T.Vector3){
      const h=1e-6;
      return f.point(p.clone().addScaledVector(axis,h),alpha)
       .sub(f.point(p.clone().addScaledVector(axis,-h),alpha)).multiplyScalar(.5/h);
     }
     near(diff(tangent).normalize().dot(normal),0,1e-5);
     assert.ok(diff(new V(1,0,0)).dot(diff(new V(0,1,0)).cross(diff(Z)))>.08);
     near(f.local(f.point(p,alpha),new V()).y,q.y);
     checks++;
    }
   }
  }
 }
 assert.ok(checks>6000);
});

test("a tight U keeps its inner shoulders apart, with greater reach on the outside",()=>{
 const c=form("tight"),f=new SlitField(curvedFrame(c));
 for(const u of [.18,.46,.79]){
  const left=rest(c,0,u,c.half),right=rest(c,2,1-u,c.half),outer=rest(c,0,u,-c.half);
  const a=f.point(left,1),b=f.point(right,1);
  assert.ok(a.x>left.x&&a.x<3.5&&b.x>3.5&&b.x<right.x);
  assert.ok(f.point(outer,1).distanceTo(outer)>a.distanceTo(left)*1.8);
  same(f.point(new V(3.5,35*(1-u),0),1),new V(3.5,35*(1-u),0));
 }
});

test("curved subdivision follows physical midpoints, surface grain and marks in both budget modes",()=>{
 const c=form("S"),f=new SlitField(curvedFrame(c),undefined,true);
 for(const compact of [true,false]){
  const g=new T.PlaneGeometry(116,74),m=new T.MeshStandardMaterial();
  m.userData.nativeGrain=true;
  const mesh=new T.Mesh(g,m),budget=compact?28000:72000,patch=stretchPatch(mesh,f,budget,compact)!;
  assert.ok(patch.added>100&&patch.added<budget);
  patch.move(.86);
  const {benchRest,normal,position}=mesh.geometry.attributes;
  let changed=0;
  for(let i=0;i<position.count;i++){
   if(benchRest.getW(i)!==-1)continue;
   const rest=new V().fromBufferAttribute(benchRest,i),p=new V().fromBufferAttribute(position,i);
   same(f.point(rest,.86),p,1e-5);near(new V().fromBufferAttribute(normal,i).length(),1,1e-5);
   if(rest.distanceTo(p)>.1)changed++;
  }
  assert.ok(changed>100);
  const sample=position.array.slice();patch.move(.1);patch.move(.86);assert.deepEqual(position.array,sample);
  patch.move(0);assert.equal(mesh.geometry,g);patch.move(.7);patch.free();assert.equal(mesh.geometry,g);
  m.dispose();g.dispose();
 }
});

test("two separately tessellated section faces meet all along the moving joint",()=>{
 for(const kind of ["S","U","tight"] as const){
  const c=form(kind,true),f=new SlitField(curvedFrame(c),undefined,true);
  const joint=Math.floor(c.segments.length/2),plane=c.segments[joint].cell[0];
  function edge(i:number){
   const corners=[rest(c,i,0,c.half),rest(c,i,1,c.half),
    rest(c,i,0,.29*c.half,0),rest(c,i,1,.29*c.half,0)];
   const g=new T.BufferGeometry().setFromPoints(corners);g.setIndex([0,2,1,1,2,3]);g.computeVertexNormals();
   const mesh=new T.Mesh(g,new T.MeshBasicMaterial()),patch=stretchPatch(mesh,f,3000,false)!;
   patch.move(1);
   const pos=mesh.geometry.attributes.position,points:T.Vector3[]=[];
   for(let k=0;k<pos.count;k++){
    const p=new V().fromBufferAttribute(pos,k);
    if(Math.abs(plane.distanceToPoint(p))<1e-5)points.push(p);
   }
   patch.free();mesh.material.dispose();g.dispose();
   return points.sort((a,b)=>a.dot(c.normal)-b.dot(c.normal));
  }
  const a=edge(joint-1),b=edge(joint);
  assert.ok(a.length>5);assert.equal(a.length,b.length);
  for(let j=0;j<a.length;j++)same(a[j],b[j],1e-5);
 }
});

test("one route drives skin, side line and marks, and a grip follows the local across direction",()=>{
 const c=form("U"),id="fish-wall",group=new T.Group(),geometry=new T.PlaneGeometry(88,72,12,12);
 const record:Partition={route:[{inside:false,curve:c,planes:[]}],constraints:[],holes:c.cells};
 const meshes=[id,"fish-lateral","fish-ribs"].map(id=>{
  const m=new T.Mesh(geometry,new T.MeshBasicMaterial());m.userData.surface={id};group.add(m);return m;
 });
 const body={edited:true,group,parts:[id,"fish-lateral","fish-ribs"],records:new Map([[id,record]])} as unknown as Fragment;
 const snapshot=JSON.stringify(record.route),slit=latestIncision(body,id)!,pull=new SlitStretch(),pinch=new MarginGrip();
 assert.equal(slit.frame.curve,c);
 const p=rest(c,2,.5,c.half),other=rest(c,2,.5,-c.half);
 assert.ok(pull.begin(body,slit,true));pull.move(.7);
 const moved=pull.adjust(body,id,p);
 assert.ok(moved.distanceTo(p)>.1);same(moved,pull.adjust(body,"fish-lateral",p));
 assert.equal(pull.adjust(body,"fish-ribs",p),p);
 assert.notEqual(meshes[0].geometry,geometry);assert.notEqual(meshes[1].geometry,geometry);
 assert.equal(meshes[2].geometry,geometry);
 pull.clear();
 assert.ok(!pinch.engage(body,id,c.nodes[0],true,false));
 assert.ok(!pinch.engage(body,id,rest(c,2,.5,0),true,false));
 assert.ok(!pinch.engage(body,"fish-ribs",p,true,false));
 assert.ok(pinch.engage(body,id,p,true,false));
 const direction=c.segments[2].side;
 assert.ok(Math.abs(direction.dot(slit.frame.across))<.78);
 pinch.pull(direction.clone().negate());near(pinch.amount,0);
 pinch.pull(c.segments[2].along.clone().multiplyScalar(2));near(pinch.amount,0);
 pinch.pull(direction.clone().multiplyScalar(20));near(pinch.amount,1);
 assert.ok(pinch.adjust(body,id,p).distanceTo(p)>pinch.adjust(body,id,other).distanceTo(other)*1.8);
 pinch.release(100);pinch.relax(200);assert.ok(pinch.amount>0&&pinch.amount<1);
 pinch.relax(421);assert.ok(!pinch.active);
 for(const m of meshes){assert.equal(m.geometry,geometry);m.material.dispose()}
 assert.equal(JSON.stringify(record.route),snapshot);
 record.route.push({inside:false,planes:[]});assert.equal(latestIncision(body,id),undefined);
 record.route.pop();assert.equal(latestIncision(body,id)?.frame.curve,c);
 geometry.dispose();
});
