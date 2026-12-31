import {test} from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {gloveGeometry} from "../app/atlas/porcine/gloveGeometry";
import {SupportMap} from "../app/atlas/porcine/palmSupport";
import {CradleBend} from "../app/atlas/porcine/cradleBend";

function rig(compact:boolean){
 const geometry=gloveGeometry("left",compact,"nest");
 const map=new SupportMap(geometry);
 geometry.setAttribute("normal",geometry.getAttribute("gloveForm"));
 geometry.deleteAttribute("gloveForm");
 const bend=new CradleBend(geometry,geometry.userData.axes);
 const {position,normal,color,gloveRest}=geometry.attributes;
 const seat=(r:number,x=0,y=0,h=r+1.7)=>{
  map.begin();
  if(r>0)for(let i=-r;i<=r;i+=.55)for(let j=-r;j<=r;j+=.55){
   const d=r*r-i*i-j*j;
   if(d>=0){map.offer(x+i,y+j,-Math.sqrt(d));map.offer(x+i,y+j,Math.sqrt(d))}
  }
  bend.restore();map.resolve(h,"nest");bend.apply(map,h);
 };
 return {geometry,map,bend,seat,position,normal,color,gloveRest};
}

test("only occupied 3D columns arrest a moving pad, including after a review restores the old footprint",()=>{
 const g=new T.PlaneGeometry(12,12);
 g.setAttribute("color",g.getAttribute("normal").clone());
 const map=new SupportMap(g);
 map.begin();assert.equal(map.loaded,false);
 for(const x of [-4.8,4.8]){
  map.offer(x,0,1);map.offer(x,0,7);
 }
 const restore=map.recall();
 assert.equal(map.loaded,true);assert.equal(map.touches(0,0,4,4.7),false);
 assert.ok(map.touches(-4.8,0,4,.1)&&map.touches(4.8,0,7.9,1));
 assert.equal(map.touches(4.8,0,9,1),false);
 map.offer(0,0,3);assert.ok(map.touches(0,0,3,.5));
 restore();assert.equal(map.touches(0,0,3,.5),false);g.dispose();
});

test("all three fingertips meet the small specimen from separate directions and release without creep",()=>{
 for(const compact of [true,false]){
  const {geometry:g,position:p,normal:n,color:c,gloveRest:r,seat}=rig(compact);
  const index=g.index!.array;
  const normal=n.array.slice(),dye=c.array.slice();
  const sample=()=>[p.array.slice(),n.array.slice(),c.array.slice()];
  const checkClearance=(radius:number)=>{
   const gap=[Infinity,Infinity,Infinity];
   for(let i=0;i<p.count;i++){
    if(r.getZ(i)<8)continue;
    const k=r.getY(i)<16?0:r.getX(i)<-15?1:2;
    const distance=Math.hypot(p.getX(i),p.getY(i),p.getZ(i)-radius-1.7)-radius;
    gap[k]=Math.min(gap[k],distance);
   }
   assert.ok(gap.every(d=>d>=-.06&&d<1.25),"fingertip clearance "+gap);
  };
  const edges=()=>{
   let high=0;
   for(let j=0;j<index.length;j++){
    const a=index[j],b=index[j%3===2?j-2:j+1];
    const before=(r.getX(a)-r.getX(b))**2+(r.getY(a)-r.getY(b))**2+(r.getZ(a)-r.getZ(b))**2;
    if(before<.04)continue;
    const now=(p.getX(a)-p.getX(b))**2+(p.getY(a)-p.getY(b))**2+(p.getZ(a)-p.getZ(b))**2;
    high=Math.max(high,now/before);
   }
   assert.ok(Math.sqrt(high)<1.7,"edge stretch "+Math.sqrt(high));
  };
  seat(12);checkClearance(12);edges();
  const first=sample();assert.notDeepEqual(n.array,normal);
  seat(5);edges();
  seat(12,6,3);assert.ok(p.array.some((x,i)=>Math.abs(x-first[0][i])>5));
  seat(12);assert.deepEqual(sample(),first);
  seat(0);assert.deepEqual(p.array,r.array);assert.deepEqual(n.array,normal);assert.deepEqual(c.array,dye);
  g.dispose();
 }
});
