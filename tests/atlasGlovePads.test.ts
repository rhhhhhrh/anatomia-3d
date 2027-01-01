import {test} from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import type {Joint} from "../app/atlas/porcine/Envelope";
import {gloveGeometry} from "../app/atlas/porcine/gloveGeometry";
import {SupportMap} from "../app/atlas/porcine/palmSupport";
import {CradleBend} from "../app/atlas/porcine/cradleBend";

test("a pad follows the subcell position on each side of a column and restores it after review",()=>{
 const g=new T.PlaneGeometry(12,12);
 g.setAttribute("color",g.getAttribute("normal").clone());
 const map=new SupportMap(g),d=new T.Vector3();
 map.offer(4.11,.23,-1.84);map.offer(4.6,.36,3.2);
 const restore=map.recall();
 const check=()=>{
  assert.ok(Math.abs(map.bearing(4.6,.36,6,4,d)-2.8)<.01&&d.z<-.999);
  assert.ok(Math.abs(map.bearing(4.11,.23,-4,4,d)-2.16)<.01&&d.z>.999);
 };
 check();map.begin();map.offer(5.4,-.6,-2);map.offer(5.4,-.6,4);
 restore();check();
 map.begin();map.offer(-4.8,0,1);map.offer(4.8,0,1);
 assert.equal(map.bearing(0,0,1,4.5,d),4.5);assert.equal(d.lengthSq(),0);
 g.dispose();
});

test("five tapered pads settle against a broad load and release without changing the support mesh",()=>{
 for(const compact of [true,false]){
  const g=gloveGeometry("left",compact,"cup");
  const axes:Joint[][]=g.userData.cupAxes;
  const mat=new T.MeshBasicMaterial({side:T.DoubleSide});
  const mesh=new T.Mesh(g,mat),ray=new T.Raycaster();
  const tips=axes.map((j,i)=>{
   const tip=new T.Vector3().fromArray(j[6]),r=j[6][3];
   const axis=tip.clone().sub(new T.Vector3().fromArray(j[5])).normalize();
   const d=axis.clone().cross(i?new T.Vector3(1,0,0):new T.Vector3(0,1,0)).normalize();
   const u=axis.clone().cross(d);
   // Cast from inside the actual mesh in each tip's own bent frame.
   const dist=(h:number,dir:T.Vector3)=>{
    ray.set(tip.clone().addScaledVector(axis,h*r),dir);
    return ray.intersectObject(mesh,false)[0].distance;
   };
   const width=(h:number)=>dist(h,u)+dist(h,u.clone().negate());
   const base=width(-.86),end=width(0)/base,cap=width(.43)/base;
   const depth=dist(-.28,d)/dist(-.28,d.clone().negate());
   assert.ok(end>.72&&end<.91&&cap>.56&&cap<.74,"digit "+i+" side widths "+[end,cap]);
   assert.ok(depth>.68&&depth<.87,"digit "+i+" back to pad "+depth);
   return {tip,r};
  });
  assert.equal(tips.length,5);
  const map=new SupportMap(g);
  g.setAttribute("normal",g.getAttribute("gloveForm"));g.deleteAttribute("gloveForm");
  const bend=new CradleBend(g,axes,true);
  const {position:p,normal:n,color:c,gloveRest:rest}=g.attributes;
  const normals=n.array.slice(),dye=c.array.slice(),index=g.index;
  const v=new T.Vector3();
  for(const radius of [33,38]){
   map.begin();const lift=radius+1.7;
   for(let x=-radius;x<=radius;x+=.55)for(let y=-radius;y<=radius;y+=.55){
    const s=radius*radius-x*x-y*y;
    if(s>=0){map.offer(x,y,-Math.sqrt(s));map.offer(x,y,Math.sqrt(s))}
   }
   bend.restore();map.resolve(lift,"cup");bend.apply(map,lift);
   const center=new T.Vector3(0,0,lift);
   for(const {tip,r} of tips){
    let gap=Infinity;
    for(let k=0;k<rest.count;k++){
     if(v.fromBufferAttribute(rest,k).distanceToSquared(tip)>(1.44*r)**2)continue;
     gap=Math.min(gap,v.fromBufferAttribute(p,k).distanceTo(center)-radius);
    }
    assert.ok(gap>=-.06&&gap<1.25,"pad clearance "+gap);
   }
  }
  map.begin();bend.restore();map.resolve(0,"cup");bend.apply(map,0);
  assert.equal(g.index,index);assert.deepEqual(p.array,rest.array);
  assert.deepEqual(n.array,normals);assert.deepEqual(c.array,dye);
  g.dispose();mat.dispose();
 }
});
