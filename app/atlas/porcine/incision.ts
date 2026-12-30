import * as T from "three";
import type {WindowCell} from "./volumeWindow";

const V=T.Vector3,clamp=T.MathUtils.clamp;
const finite=(p:T.Vector3)=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z);
type Span=(normal:T.Vector3)=>number;
export type Opening={cell:WindowCell;top:T.Vector3;direction:T.Vector3;normal:T.Vector3;side:T.Vector3;length:number;depth:number;half:number};

// Form an actual tapered notch, not a projected line. The limiting planes
// use a local chord, a common eye plane and the nearest continuous patch.
// A curved surface can leave the last few percent of either end uncut.
// This is a bounded geometric approximation, not a force or depth reading.
export function incision(points:readonly T.Vector3[],eye:T.Vector3,support:Span,reach:number,spread:number):Opening|undefined{
 if(points.length<2||!points.every(finite)||!finite(eye)||![reach,spread].every(Number.isFinite))return;
 const a=points[0],b=points[points.length-1],length=a.distanceTo(b);
 if(!Number.isFinite(length)||length<1e-6)return;
 const direction=b.clone().sub(a).normalize();
 const top=a.clone().lerp(b,.5);
 const normal=eye.clone().sub(top).normalize();
 if(Math.abs(normal.dot(direction))>.93)return;
 const side=new V().crossVectors(normal,direction);
 if(side.lengthSq()<1e-8)return;
 side.normalize();normal.crossVectors(direction,side).normalize();
 let z=-Infinity;
 for(const p of points)z=Math.max(z,p.dot(normal));
 const available=z-support(normal.clone());
 if(!Number.isFinite(available)||available<1e-6)return;
 top.addScaledVector(normal,z-normal.dot(top));
 const depth=available*clamp(reach,2,100)*.01;
 const half=Math.min(length,available*1.65)*clamp(spread,3,24)*.005;
 if(!(half>1e-7)||!Number.isFinite(depth))return;
 const cell:T.Plane[]=[];
 // Broadest at the surface, narrowing toward the floor. At 100% the
 // underside is just beyond the far support of this member alone.
 const taper=.71*half/depth;
 const add=(n:T.Vector3,offset:number)=>cell.push(new T.Plane(n,offset-top.dot(n)).normalize());
 for(const sign of [-1,1]){
  const v=side.clone().multiplyScalar(sign);
  const wall=v.clone().addScaledVector(normal,taper);
  // The short tips have no axial taper. Even a raised fold between
  // sampled points stays within the two ends of the user's stroke.
  for(const end of [-1,1]){
   add(wall.clone().addScaledVector(direction,end*.66*half/length),half);
   add(v.clone().addScaledVector(direction,end*3.5*half/length),1.75*half);
  }
 }
 add(normal.clone(),reach>=100?depth*1.0001:depth);
 return {cell,top,direction,normal,side,length,depth,half};
}
