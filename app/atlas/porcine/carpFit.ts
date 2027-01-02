import * as T from "three";
import {orbit,olfactory} from "./carpOrbit";
import {seatCarp} from "./carpSeat";
import {shapeFin} from "./carpFin";
import {muzzle,oralRing,seatBarbels} from "./carpJaw";
import {headWidth} from "./carpContact";
import type {Surface} from "./serialSection";

const {smoothstep:smooth,lerp}=T.MathUtils;

const originals=new WeakMap<T.BufferGeometry,T.BufferAttribute>();
export const surveyRest=(g:T.BufferGeometry)=>originals.get(g)??g.attributes.position;

export function rostrum(x:number,y:number,z:number){
 const h=1-smooth(x,-183,-151);
 const bridge=(x+185)*.51*h*h;
 const chin=-11+.19*(x+166);
 return [x-bridge,chin+(y-chin)*(1+.169*h),z*(1+.117*h)] as const;
}

// The first pass adjusts heights, leaving X and Z fixed. Every part
// at the same station, including ribs and both sides of the flank,
// undergoes the same map. The separate operculum uses its original seat.
const profile=[
 [-186,-1.2,1.12,1.22],[-170,.52,1.39,1.22],[-155,-.26,1.30,1.084],
 [-144,.15,1.304,1.033],[-134,.26,1.253,.984],[-118,.34,1.182,.958],[-93,.93,1.064,.925],
 [-70,3.36,.963,.89],[-41,5.03,.906,.867],[-14,5.39,.878,.854],[17,4.61,.852,.856],
 [37,4.35,.887,.864],[67,3.22,1.01,.972],[96,1.86,1.095,1.073],
 [112,0,1.071,1.17],[135,-1,1,1.1],[185,0,1,1]
];
export const stationHeight=(x:number,y:number,revision:1|2=2)=>{
 let i=0;
 while(i+2<profile.length&&profile[i+1][0]<x)i++;
 const a=profile[i],b=profile[i+1];
 const d=b[0]-a[0];
 const t=T.MathUtils.clamp((x-a[0])/d,0,1),v=1-t;
 const station=(k:number)=>{
  const prev=profile[i-1]??a,next=profile[i+2]??b;
  const start=d*(b[k]-prev[k])/(b[0]-prev[0]);
  const end=d*(next[k]-a[k])/(next[0]-a[0]);
  return lerp(a[k],b[k],t*t*(3-2*t))+v*t*(start*v-end*t);
 };
 const mid=station(1),ratio=lerp(station(3),station(2),smooth(y,-4,4));
 const ellipse=Math.hypot((x+124+.12*y)/23,(y+8)/32);
 const seat=smooth(ellipse,1.038,1.382);
 const y0=y+(mid+(ratio-1)*y)*seat;
 if(revision===1)return y0;
 if(x< -151){
  const nose=smooth(-x,151,170);
  const throat=1-smooth(y0,-22,-12);
  const crown=smooth(y0,-7,4);
  const arc=smooth(-y0,21,35)*(1-smooth(-x,167,185));
  return y0-nose*(2.64+2.03*throat+.51*crown-3.87*arc)*seat;
 }
 return y0-3.92*smooth(x,91,114)-1.12*smooth(x,108,124);
};

// Bring both jaws, the snout, and their attached optical and sensory
// parts forward as one continuous section. At the other end of the fish,
// the terminal scales continue further along the midline than along
// the dorsal and ventral margins. Progress from the last full section
// to the rounded end of the peduncle, preserving the skin seam and
// the order of the rings. h is the posture-corrected height.
function mountedStation(x:number,h:number){
 if(x< -151){
  const bridge=smooth(-x,156,189);
  return x-bridge*(4.27+.44*smooth(h,-9,1));
 }
 const a=(h+5.3)/18.1;
 return x+smooth(x,93,124)*(3.64+10.55/(1+a*a));
}
// Beyond the last return-wall ring (x=110.7), away from the incision bed.
const taper=(x:number)=>1-.332*smooth(x,113,124);

// Share the shape with the offline pigment registration. Neither
// routine depends on the viewpoint of the live experiment.
export function surveyPoint(x:number,y:number,z:number){
 const h=stationHeight(x,y);
 return [mountedStation(x,h),h,taper(x)*z] as const;
}

function posture(g:T.BufferGeometry,revision:1|2){
 const {position:p,normal:n}=g.attributes;
 if(!(p instanceof T.BufferAttribute)||!n||p.count!==n.count)return;
 if(!originals.has(g))originals.set(g,p);
 const out=p.clone(),norm=n.clone();
 const normal=new T.Vector3();
 const e=.016;
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i);
  const h=stationHeight(x,y,revision);
  out.setY(i,h);
  const dx=(stationHeight(x+e,y,revision)-stationHeight(x-e,y,revision))/(2*e);
  const dy=(stationHeight(x,y+e,revision)-stationHeight(x,y-e,revision))/(2*e);
  normal.fromBufferAttribute(n,i);
  normal.y/=dy;
  normal.x-=normal.y*dx;
  if(revision===2&&(x>93||x< -151)){
   const z=p.getZ(i),w=taper(x);
   out.setX(i,mountedStation(x,h));out.setZ(i,z*w);
   // Inverse transpose of the two shears and transverse contraction.
   const dw=(taper(x+e)-taper(x-e))/(2*e);
   const u=(mountedStation(x+e,h)-mountedStation(x-e,h))/(2*e);
   const v=(mountedStation(x,h+e)-mountedStation(x,h-e))/(2*e);
   normal.z/=w;
   normal.x=(normal.x-z*dw*normal.z)/u;
   normal.y-=v*normal.x;
  }
  normal.normalize();
  norm.setXYZ(i,normal.x,normal.y,normal.z);
 }
 g.setAttribute("position",out);g.setAttribute("normal",norm);
 g.computeBoundingBox();g.computeBoundingSphere();
}

const targets:Record<string,number>={"fish-body":37683,"fish-eye":5406};

// A refit of the mounted model only. No change to the archival GLB.
// The optical charts use the stored chart coordinates before fitting.
// Ray hits, shadows, hand contact and CPU rendering use the fitted XYZ.
export function carpFit(surfaces:readonly Surface[],revision:1|2=2,folded?:boolean){
 const source=surfaces.find(s=>s.id==="fish-body")?.geometry;
 const front=source?.attributes.position;
 const breadth=headWidth(front);
 if(!source||!breadth||originals.has(source))return;
 for(const {id,geometry:g} of surfaces){
  if(id==="fish-mouth"){oralRing(g,revision);continue}
  if(id==="fish-barbels"){seatBarbels(g,revision);continue}
  if(!id||!Object.hasOwn(targets,id)||!g.index||originals.has(g))continue;
  const {position:p,normal:n,fishZone:zone}=g.attributes;
  if(!(p instanceof T.BufferAttribute)||!n||targets[id]&&targets[id]!==p.count)continue;
  const shell=id==="fish-body",eye=id==="fish-eye";
  if(eye&&zone?.count!==p.count)continue;
  const next=p.clone();
  for(let i=0;i<p.count;i++){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
   if(shell){
    if(x>=-151)continue;
    const tube=i>=35584&&i<35840?olfactory(x,y,z,breadth,revision):undefined;
    next.setXYZ(i,...(tube?rostrum(...tube):muzzle(i,...rostrum(x,y,z),revision)));
   }else if(eye){
    const seat=orbit(zone.getX(i),x,y,z,breadth,revision);
    if(seat)next.setXYZ(i,...rostrum(...seat));
   }
  }
  originals.set(g,p);
  g.setAttribute("position",next);g.deleteAttribute("normal");g.computeVertexNormals();
  if(shell){
   const fresh=g.attributes.normal;
   for(let i=0;i<p.count;i++){
    if(p.getX(i)<-151)continue;
    fresh.setXYZ(i,n.getX(i),n.getY(i),n.getZ(i));
   }
  }
  g.computeBoundingBox();g.computeBoundingSphere();
 }
 for(const {id,geometry} of surfaces){
  if(!id?.startsWith("fish-")||id==="fish-operculum")continue;
  posture(geometry,revision);shapeFin(id,geometry,revision,folded);
 }
 if(revision===2)seatCarp(surfaces);
}
