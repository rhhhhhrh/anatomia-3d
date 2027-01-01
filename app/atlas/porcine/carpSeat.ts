import * as T from "three";
import type {Surface} from "./serialSection";
import {sweepGrid} from "./digestFilm";
const {smoothstep:smooth,lerp}=T.MathUtils;

// The three tight inside bends of the swept intestine reverse the order
// of neighbouring rings in the raw model. Relax the concave half of
// each cross-section in its transported frame. Keep outer fibres, both
// end caps, topology and all positions away from each return unchanged.
function easeGut(g:T.BufferGeometry){
 const p=g.attributes.position;
 const count=225,sides=18;
 if(p.count!==2+count*sides||!g.index||!sweepGrid(g.index,count,sides))return;
 const at=new T.Vector3();
 const path=Array.from({length:count},(_,j)=>{
  const c=new T.Vector3();
  for(let i=0;i<sides;i++)c.add(at.fromBufferAttribute(p,1+j*sides+i));
  return c.multiplyScalar(1/sides);
 });
 const back=new T.Vector3(),bend=new T.Vector3(),axis=new T.Vector3();
 for(const [from,through,squeeze] of [[43,49,.369],[76,79,.513],[167,171,.606]]){
  for(let j=from-5;j<=through+5;j++){
   const c=path[j],w=smooth(j,from-5,from)*(1-smooth(j,through,through+5))*squeeze;
   axis.subVectors(path[j+1],path[j-1]).normalize();
   bend.subVectors(path[j+3],c).normalize().add(back.subVectors(path[j-3],c).normalize());
   bend.addScaledVector(axis,-axis.dot(bend)).normalize();
   for(let i=0;i<sides;i++){
    const k=1+j*sides+i;
    at.fromBufferAttribute(p,k).sub(c);
    const inset=Math.max(0,bend.dot(at));
    at.addScaledVector(bend,-w*inset*(.71+.29*inset/Math.max(.01,at.length()))).add(c);
    p.setXYZ(k,at.x,at.y,at.z);
   }
  }
 }
 g.computeVertexNormals();
}

// The unmounted file has a short segment of the outer intestinal loop
// and two points on a rib embedded in the abdominal plate. Seat them in
// the cavity. Both corrections fade to zero before the opposite loops.
// The z derivative stays positive, so the volume cannot turn inside out.
function seatViscera(id:string,g:T.BufferGeometry){
 const gut=id==="fish-intestine";
 if(!gut&&id!=="fish-ribs")return;
 if(gut)easeGut(g);
 const {position:p,normal:n}=g.attributes;
 const cx=gut?-3.1:40,cy=gut?-25.2:-7;
 const rx=gut?14.1:7.2,ry=gut?10.9:6.3,depth=gut?1.58:.46;
 const normal=new T.Vector3();
 for(let i=0;i<p.count;i++){
  const z=p.getZ(i);
  if(z<=12)continue;
  const x=(p.getX(i)-cx)/rx,y=(p.getY(i)-cy)/ry;
  const d=depth*Math.exp(-x*x-y*y);
  const u=Math.min((z-12)/10,1);
  const shift=d*u*u*(3-2*u);
  p.setZ(i,z-shift);
  normal.fromBufferAttribute(n,i);
  normal.z/=1-.6*d*u*(1-u);
  normal.x-=normal.z*2*x*shift/rx;
  normal.y-=normal.z*2*y*shift/ry;
  normal.normalize();
  n.setXYZ(i,normal.x,normal.y,normal.z);
 }
 g.computeBoundingBox();g.computeBoundingSphere();
}

// Seat the two long rims of the removable flank. In the original chart the
// assembly has a small raised step. The step and the averaged normal on the
// opposing return can look like a straight cut even on an intact specimen.
// Work on the mounted instance, before making any actual incisions.
function seatFlank(surfaces:readonly Surface[]){
 const g=surfaces.find(s=>s.id==="fish-wall")?.geometry;
 const body=surfaces.find(s=>s.id==="fish-body")?.geometry;
 if(!g||!body)return;
 const {position:p,normal:n}=g.attributes;
 const {position:q,normal:m}=body.attributes;
 const count=51*133,ring=108;
 if(p?.count!==27438||q?.count!==37683||!n||!m)return;
 const v=new T.Vector3(),s=new T.Vector3(),w=new T.Vector3();
 const ease=(x:number)=>smooth(x,-132,-121)*(1-smooth(x,96,109));
 for(const start of [0,50]){
  const step=start===0?1:-1;
  for(let j=start;j<count;j+=51){
   // Tuck both sides in together, preserving the thickness of the
   // section. Smooth it over two rows before the first row of scales.
   const a=ease(p.getX(j));
   if(!a)continue;
   for(const offset of [0,count]){
    p.setZ(j+offset,p.getZ(j+offset)-a*.292);
    p.setZ(j+step+offset,p.getZ(j+step+offset)-a*.118);
   }
  }
  let left=start;
  for(let i=1;i<1+191*ring;i+=ring){
   for(let k=i+1;k<i+ring/2;k++){
    const x=q.getX(k),y=q.getY(k),a=ease(x);
    if(!a||q.getZ(k)<=0)continue;
    while(left+51<count-51&&p.getX(left+51)<x)left+=51;
    while(left>=51&&p.getX(left)>x)left-=51;
    const right=left+51;
    const t=T.MathUtils.clamp((x-p.getX(left))/(p.getX(right)-p.getX(left)),0,1);
    const dy=(y-lerp(p.getY(left),p.getY(right),t))*step;
    if(dy< -1.33||dy>1.6||Math.abs(q.getZ(k)-lerp(p.getZ(left),p.getZ(right),t))>2.14)continue;
    const weight=a*smooth(dy,-1.33,-.44)*(1-smooth(dy,1.12,1.6));
    s.fromBufferAttribute(n,left).lerp(w.fromBufferAttribute(n,right),t).normalize();
    v.fromBufferAttribute(m,k).lerp(s,weight).normalize();
    m.setXYZ(k,v.x,v.y,v.z);
   }
  }
 }
 g.computeBoundingBox();g.computeBoundingSphere();
}


export function seatCarp(surfaces:readonly Surface[]){
 seatFlank(surfaces);
 for(const {id,geometry} of surfaces)if(id)seatViscera(id,geometry);
}
