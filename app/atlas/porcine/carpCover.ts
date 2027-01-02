import * as T from "three";
import type {Surface} from "./serialSection";

type Facet={x:number;y:number;z:number;ux:number;uy:number;uz:number;vx:number;vy:number;vz:number;inv:number};
// Sample the upper envelope of the mounted near flank, never a depth
// map from the camera. Only triangles near the cover enter the bins.
export function contactBed(surfaces:readonly Surface[],seam=false){
 const cells=new Map<number,Facet[]>();
 for(const {id,geometry:g} of surfaces){
  if(id!=="fish-body"&&id!=="fish-wall")continue;
  const p=g.attributes.position,indices=g.index?.array;
  if(!p||!indices)return;
  for(let k=0;k<indices.length;k+=3){
   const i=indices[k],j=indices[k+1],l=indices[k+2];
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i),u=p.getX(j),v=p.getY(j),w=p.getZ(j),a=p.getX(l),b=p.getY(l),c=p.getZ(l);
   if(seam?(id!=="fish-body"||i>=20630||Math.max(z,w,c)<0):Math.max(x,u,a)<-148||Math.min(x,u,a)>-94||Math.max(y,v,b)<-44||Math.min(y,v,b)>32||Math.max(z,w,c)<5)continue;
   const ux=u-x,uy=v-y,vx=a-x,vy=b-y,det=ux*vy-uy*vx;
   if(Math.abs(det)<1e-9)continue;
   const face={x,y,z,ux,uy,uz:w-z,vx,vy,vz:c-z,inv:1/det};
   for(let row=Math.floor(Math.min(y,v,b)/3);row<=Math.floor(Math.max(y,v,b)/3);row++)
    for(let col=Math.floor(Math.min(x,u,a)/3);col<=Math.floor(Math.max(x,u,a)/3);col++){
     const key=col+row*128;
     let list=cells.get(key);if(!list){list=[];cells.set(key,list)}
     list.push(face);
    }
  }
 }
 return (x:number,y:number)=>{
  const bin=cells.get(Math.floor(x/3)+Math.floor(y/3)*128);
  let height=-Infinity;
  if(bin)for(const q of bin){
   const x0=x-q.x,y0=y-q.y;
   const u=(x0*q.vy-y0*q.vx)*q.inv,v=(y0*q.ux-x0*q.uy)*q.inv;
   if(u>=-1e-8&&v>=-1e-8&&u+v<=1.00000001)height=Math.max(height,q.z+u*q.uz+v*q.vz);
  }
  return height;
 };
}

const {smoothstep}=T.MathUtils;
const registered=new WeakSet<T.BufferGeometry>();
export const fittedOperculum=(g:T.BufferGeometry)=>registered.has(g);

// Height, centre and half-width of the supporting oval in specimen
// coordinates. The lower return bends towards the jaw, the upper margin
// narrows at the hinge. Multiply the width by the native unit-sphere u.
// Both near-side views inform this single pose; there is no live camera.
const stations=[
 [-31,-131.9,20.6],[-26,-127.32,18.8],[-20,-123,16.9],
 [-12,-119.8,15.1],[-3,-118.65,14.68],[6,-119.2,15.77],
 [14,-121.4,16.4],[21,-122.5,17.8],[26,-120.5,19.24]
];
function lateral(y:number,u:number){
 let i=0;
 while(i<stations.length-2&&stations[i+1][0]<y)i++;
 const a=stations[i],b=stations[i+1],before=stations[i-1]??a,after=stations[i+2]??b;
 const dy=b[0]-a[0],t=(y-a[0])/dy,r=1-t;
 function channel(k:number){
  const first=(b[k]-before[k])/(b[0]-before[0]),last=(after[k]-a[k])/(after[0]-a[0]);
  return a[k]+t*t*(3-2*t)*(b[k]-a[k])+dy*t*r*(r*first-t*last);
 }
 return channel(1)+u*channel(2);
}

// A closed thin plate, including its inner surface. The two halves of
// the original chart meet at w=0. Seat the hinge close to the cheek,
// then lift the posterior roll continuously away from that seat.
// No photo, view selection, texture edit or vertex duplication is needed.
export function seatOperculum(surfaces:readonly Surface[]){
 const g=surfaces.find(s=>s.id==="fish-operculum")?.geometry;
 if(!g||registered.has(g)||g.index?.count!==6480)return false;
 const {position:p,atlasWild:f}=g.attributes;
 if(!(p instanceof T.BufferAttribute)||p.itemSize!==3||p.count!==1082||f?.count!==1082||f.itemSize!==4)return false;
 if(!surfaces.some(s=>s.id==="fish-wall"&&s.geometry.attributes.position?.count===27438)||
    !surfaces.some(s=>s.id==="fish-body"&&s.geometry.attributes.position?.count===37683))return false;
 const height=contactBed(surfaces);
 if(!height)return false;
 const out=p.clone();
 for(let i=0;i<p.count;i++){
  const u=f.getX(i),v=f.getY(i),w=f.getZ(i);
  if(f.getW(i)!==-1||!(Math.abs(u*u+v*v+w*w-1)<1e-5))return false;
  const y=-2.5+28.5*v,x=lateral(y,u),bed=height(x,y);
  if(!(bed>8&&bed<34))return false;
  const free=smoothstep(u,.05,.94),hinge=smoothstep(-u,.24,.89);
  const base=.01+.24*free-.115*hinge;
  // Keep a rounded rim at finite mesh resolution. Compressing the
  // return into a line can make diagonals intersect on the lower bend.
  const thickness=w/Math.sqrt(.275**2+(1-.275**2)*w*w);
  const dome=(.91+.08*v)*(thickness+Math.hypot(thickness,.61));
  const roll=.35*free*smoothstep(w,.04,.34)*Math.exp(-((w-.43)**2)/.064);
  out.setXYZ(i,x,y,bed+base+dome+roll);
 }
 g.setAttribute("position",out);g.deleteAttribute("normal");g.computeVertexNormals();
 g.computeBoundingBox();g.computeBoundingSphere();
 registered.add(g);
 return true;
}

// Seat each join against the actual neighbouring triangles after the
// soft posture change. The two shells do not share a tessellation.
// Move inside and outside equally to preserve thickness at the return.
export function followSeam(surfaces:readonly Surface[]){
 const wall=surfaces.find(s=>s.id==="fish-wall")?.geometry;
 if(!wall||wall.attributes.position.count!==27438)return;
 const height=contactBed(surfaces,true);
 if(!height)return;
 const p=wall.attributes.position,offset=51*133;
 for(const start of [0,50])for(let i=1;i<132;i++){
  const j=i*51+start,step=start===0?1:-1;
  const x=p.getX(j),y=p.getY(j);
  const gap=height(x,y)-p.getZ(j);
  if(!Number.isFinite(gap)||Math.abs(gap)>.416)continue;
  const ease=smoothstep(x,-132,-121)*(1-smoothstep(x,96,109));
  const dz=(gap-T.MathUtils.clamp(gap,.018,.102))*ease;
  for(const k of [j,j+offset]){
   p.setZ(k,p.getZ(k)+dz);
   p.setZ(k+step,p.getZ(k+step)+.34*dz);
  }
 }
 p.needsUpdate=true;
 wall.computeBoundingBox();wall.computeBoundingSphere();
}
