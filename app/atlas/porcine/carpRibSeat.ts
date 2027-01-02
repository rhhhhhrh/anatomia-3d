import * as T from "three";
import type {Surface} from "./serialSection";

const V=T.Vector3,{smoothstep:smooth}=T.MathUtils;
const fitted=new WeakSet<T.BufferGeometry>();

// Sample the +Z cavity return of the posed torso and the opposing
// -Z envelope of the liver. Exclude all external scale shells.
function support(g:T.BufferGeometry,side:1|-1){
 const p=g.attributes.position,I=g.index?.array;
 if(!I||!p||(side===1&&(p.count!==37683||I.length!==73590*3)))return;
 const bins=new Map<number,number[][]>();
 for(let f=0;f<I.length;f+=3){
  const a=I[f],b=I[f+1],c=I[f+2];
  if(Math.max(a,b,c)>=20630)continue;
  const x=p.getX(a),y=p.getY(a),z=p.getZ(a),u=p.getX(b)-x,v=p.getY(b)-y,r=p.getX(c)-x,t=p.getY(c)-y;
  const det=u*t-v*r;
  if(side*det<=1e-9||Math.min(z,p.getZ(b),p.getZ(c))>=0)continue;
  const lo=x+Math.min(0,u,r),hi=x+Math.max(0,u,r),low=y+Math.min(0,v,t),high=y+Math.max(0,v,t);
  if(lo>65||hi< -110||low>24||high< -50)continue;
  const face=[x,y,z,u,v,r,t,p.getZ(b)-z,p.getZ(c)-z,1/det];
  for(let j=Math.floor(low/4);j<=Math.floor(high/4);j++)
   for(let i=Math.floor(lo/4);i<=Math.floor(hi/4);i++){
    const key=i+128*j,bin=bins.get(key);
    if(bin)bin.push(face);else bins.set(key,[face]);
   }
 }
 return (x:number,y:number)=>{
  let inner=-Infinity;
  const list=bins.get(Math.floor(x/4)+128*Math.floor(y/4));
  if(list)for(const q of list){
   const a=x-q[0],b=y-q[1],u=(a*q[6]-b*q[5])*q[9],v=(q[3]*b-q[4]*a)*q[9];
   if(u>=-1e-7&&v>=-1e-7&&u+v<=1.0000001)inner=Math.max(inner,side*(q[2]+u*q[7]+v*q[8]));
  }
  return side*inner;
 };
}

// v4 only, after the common deformation and before issuing the native
// section signature. Preserve the first two root rings and every point
// of the existing removable (positive-Z) preparation. Dimensions describe
// this teaching mesh and are not measurements of an individual animal.
export function carpRibSeat(surfaces:readonly Surface[]){
 const body=surfaces.find(s=>s.id==="fish-body")?.geometry;
 const liver=surfaces.find(s=>s.id==="fish-liver")?.geometry;
 const g=surfaces.find(s=>s.id==="fish-ribs")?.geometry;
 const p=g?.attributes.position,n=g?.attributes.normal;
 if(!body||!liver||!g||fitted.has(g)||!(p instanceof T.BufferAttribute)||!(n instanceof T.BufferAttribute)||
    !g.index||p.count!==3408||n.count!==p.count||g.index.count!==6656*3||
    g.drawRange.start||g.drawRange.count<g.index.count)return false;
 const inner=support(body,1),limit=support(liver,-1);if(!inner||!limit)return false;
 const out=p.clone(),moved=new Uint8Array(p.count);
 const point=(i:number)=>new V().fromBufferAttribute(p,i);
 const set=(i:number,v:T.Vector3)=>{out.setXYZ(i,v.x,v.y,v.z);moved[i]=1};
 let start=0;
 for(let j=0;j<20;j++){
  // Each far rib has a pole, fourteen octagonal stations and a tip.
  // Its near mate has six stations, except for the final two pairs.
  const old=Array.from({length:14},(_,k)=>{
   const c=new V();
   for(let i=0;i<8;i++)c.add(point(start+1+k*8+i));
   return c.multiplyScalar(1/8);
  });
  if(old[7].z>=-12||old[0].y<=old[7].y)return false;
  const phase=.73*j+.092*j*j;
  const scale=(k:number)=>1-smooth(k,1,4)*(.566+.035*Math.sin(phase+.18*k));
  const curve=old.map((c,k)=>{
   if(k<2)return c.clone();
   // Ease the final, crowded tips back from the turning belly seam.
   const t=k-1.18*smooth(j,12,17)*smooth(k,8,13);
   const m=Math.min(12,Math.floor(t)),q=old[m].clone().lerp(old[m+1],t-m);
   const w=smooth(k,1,5);
   q.x+=w*(.63*Math.sin(phase+.36*k)+.34*Math.sin(.49*j-.4*k));
   q.y+=w*.38*Math.sin(.65*j+.46*k);
   const bed=inner(q.x,q.y);
   if(!Number.isFinite(bed))return q;
   const radius=(1.48-1.14*k/13)*scale(k);
   // Reserve room for the mobile belly return to sweep inward during
   // spreading. Keep the roots fixed and taper the allowance at the seam.
   const travel=.55*smooth(k,4,8)*(1-smooth(k,10,13));
   const target=bed+radius+.52+travel+.17*Math.sin(phase+.52*k);
   // Smooth approach on either side of the arc, with a narrow
   // unoccupied interval between the cortex and the inner wall.
   const gap=target-q.z;
   q.z+=w*.5*(gap+Math.sqrt(gap*gap+1.44));
   // Where the posterior hepatic lobe approaches the return, share
   // the available space instead of forcing the shaft into a lobe.
   const ceiling=limit(q.x,q.y);
   if(ceiling>bed&&ceiling-bed<3)q.z=Math.min(q.z,(ceiling+bed)*.5);
   return q;
  });
  const tangent=(path:T.Vector3[],k:number)=>path[Math.min(13,k+1)].clone().sub(path[k-1]).normalize();
  for(let k=2;k<14;k++){
   const turn=new T.Quaternion().setFromUnitVectors(tangent(old,k),tangent(curve,k));
   const index=start+1+8*k;
   for(let i=index;i<index+8+(k===13?1:0);i++){
    const offset=point(i).sub(old[k]).applyQuaternion(turn).multiplyScalar(scale(k));
    set(i,offset.add(curve[k]));
   }
  }
  start+=114+(j<18?50:114);
 }
 const normal=n.array.slice();
 g.setAttribute("position",out);g.computeVertexNormals();
 for(let i=0;i<p.count;i++)if(!moved[i])n.setXYZ(i,normal[3*i],normal[3*i+1],normal[3*i+2]);
 n.needsUpdate=true;g.computeBoundingBox();g.computeBoundingSphere();fitted.add(g);
 return true;
}
