import * as T from "three";
import {locateCurve,type CurvedPath} from "./curvedPath";
import type {Surface} from "./serialSection";

type Basis={up:T.Vector3;across:T.Vector3;along:T.Vector3;center:T.Vector3;reach:number;eps:number;curve?:CurvedPath};
type Seat={offset:number;tilt:number;normal:T.Vector3;tint:T.Color;error:number};
export type RimPoint={p:T.Vector3;n:T.Vector3;color:T.Color;cross:number;height:number;span:number;seat?:Seat;across?:T.Vector3};
const {clamp}=T.MathUtils;

// Locate the outside shoulder on the retained shell. Intersect only its
// original triangles in the incision frame. A nearer section wall or a
// different overlapping layer is not a valid support for this strip.
export function seatRim(s:Surface,b:Basis,chains:(RimPoint|undefined)[][],skin?:Uint8Array){
 const g=s.geometry,{position:p,normal:n,color:c}=g.attributes;
 if(!p||!n)return;
 const steps=chains[0].length-1,stride=2*b.reach/steps;
 const x=new Float64Array(p.count),h=new Float64Array(p.count),z=new Float64Array(p.count);
 const q=new T.Vector3(),normal=new T.Vector3();
 const pigment=(s.material as T.MeshStandardMaterial).color??new T.Color(0xffffff);
 for(let i=0;i<p.count;i++){
  q.fromBufferAttribute(p,i);
  if(b.curve){
   locateCurve(b.curve,q,q);
   x[i]=q.y;z[i]=q.z+b.curve.depth;h[i]=steps*q.x;continue;
  }
  q.sub(b.center);
  x[i]=q.dot(b.across);z[i]=q.dot(b.up);h[i]=(q.dot(b.along)+b.reach)/stride;
 }
 const idx=g.index,end=Math.min(g.drawRange.start+g.drawRange.count,idx?.count??p.count);
 for(let i=g.drawRange.start;i+2<end;i+=3){
  const a=idx?idx.getX(i):i,r=idx?idx.getX(i+1):i+1,t=idx?idx.getX(i+2):i+2;
  if(skin&&!(skin[a]&&skin[r]&&skin[t]))continue;
  const lo=Math.max(0,Math.ceil(Math.min(h[a],h[r],h[t])-1e-6));
  const hi=Math.min(steps,Math.floor(Math.max(h[a],h[r],h[t])+1e-6));
  if(hi<lo||Math.max(z[a],z[r],z[t])<=0)continue;
  const dx=x[r]-x[a],ex=x[t]-x[a],dy=h[r]-h[a],ey=h[t]-h[a],det=dx*ey-ex*dy;
  if(Math.abs(det)<b.eps*1e-5)continue;
  const left=Math.min(x[a],x[r],x[t]),right=Math.max(x[a],x[r],x[t]);
  for(let j=lo;j<=hi;j++)for(let side=0;side<2;side++){
   const node=chains[side][j];
   if(!node||!node.span)continue;
   const sign=side?1:-1;
   if(sign*(node.cross-(side?right:left))>=0)continue;
   const slope=clamp(sign*node.n.dot(node.across??b.across)/Math.max(.3,node.n.dot(b.up)),-.88,.88);
   const offset=.293*node.span/Math.sqrt(1+slope*slope);
   const target=node.cross+sign*offset;
   if(target<left-b.eps||target>right+b.eps)continue;
   const u=((target-x[a])*ey-(j-h[a])*ex)/det;
   const v=(dx*(j-h[a])-dy*(target-x[a]))/det,w=1-u-v;
   if(Math.min(w,u,v)<-1e-5)continue;
   if(b.curve){
    // Close arcs can be neighbours in space and remote in parameter.
    // Reject interpolation across a fold to unrelated tissue.
    q.set(w*p.getX(a)+u*p.getX(r)+v*p.getX(t),w*p.getY(a)+u*p.getY(r)+v*p.getY(t),
     w*p.getZ(a)+u*p.getZ(r)+v*p.getZ(t));
    if(q.distanceToSquared(node.p)>node.span*node.span*.49)continue;
   }
   const tilt=(node.height-(w*z[a]+u*z[r]+v*z[t]))/offset;
   const error=Math.abs(tilt-slope);
   if(error>.49||Math.abs(tilt)>.98||error>=(node.seat?.error??Infinity))continue;
   normal.set(w*n.getX(a)+u*n.getX(r)+v*n.getX(t),w*n.getY(a)+u*n.getY(r)+v*n.getY(t),
    w*n.getZ(a)+u*n.getZ(r)+v*n.getZ(t)).normalize();
   if(normal.dot(node.n)<.79||normal.dot(b.up)<.16)continue;
   const tint=c?new T.Color(w*c.getX(a)+u*c.getX(r)+v*c.getX(t),w*c.getY(a)+u*c.getY(r)+v*c.getY(t),
    w*c.getZ(a)+u*c.getZ(r)+v*c.getZ(t)).multiply(pigment):pigment.clone();
   node.seat={offset,tilt,normal:normal.clone(),tint,error};
  }
 }
}
