import * as T from "three";
import type {Surface} from "./serialSection";
import type {WindowCell} from "./volumeWindow";

// Shallow tissue relief on two intersecting cut walls is independent.
// Clip across its unraised datum at a shared seam. Otherwise each wall
// can recede past the other and leave a view through to the far shell.
// New caps are owned temporaries. Prior cuts belong to undo history and
// must be cloned before a vertex is edited; the caller disposes the copies.
export function seatRelief(s:Surface,retain:WindowCell,holes:readonly WindowCell[],copies?:Surface[]){
 const base=s.reliefPlane;
 if(!base||!s.face||(!retain.length&&!holes.length))return s;
 const g=s.geometry,p=g.attributes.position,index=g.index;
 const n=base.normal,v=new T.Vector3();
 const span=new Float64Array(p.count);
 const epsilon=Math.max(1,Math.abs(base.constant))*2**-21;
 // Measure along this wall. A nearly parallel neighbour is close in 3D
 // for its whole length, even when its seam is many cells away.
 const zones=[retain,...holes].map(planes=>planes.map(f=>{
   const dot=f.normal.dot(n);
   const sine=Math.sqrt(Math.max(0,1-dot*dot));
   return {f,dot,scale:sine<1e-6?1:1/sine};
 }));
 // Distance from the intersection is Lipschitz on the reference plane.
 // Pin every vertex of a crossing triangle, even if the edge happens to
 // run between two rows of the field. Interpolate only in the next rows.
 function edge(a:number,b:number){
   const x=p.getX(a)-p.getX(b),y=p.getY(a)-p.getY(b),z=p.getZ(a)-p.getZ(b);
   const h=x*n.x+y*n.y+z*n.z;
   const r=x*x+y*y+z*z-h*h;
   if(r>span[a])span[a]=r;
   if(r>span[b])span[b]=r;
 }
 for(let i=0;i<(index?.count??p.count);i+=3){
   const a=index?index.getX(i):i,b=index?index.getX(i+1):i+1,c=index?index.getX(i+2):i+2;
   edge(a,b);edge(b,c);edge(c,a);
 }
 let out:Surface|undefined;
 for(let i=0;i<p.count;i++){
   v.fromBufferAttribute(p,i);
   const depth=base.distanceToPoint(v);
   const radius=Math.sqrt(span[i]),width=Math.max(.52*radius,epsilon);
   v.addScaledVector(n,-depth);
   let t=1;
   for(const zone of zones){
     let nearest=Infinity,entry=1,exit=1;
     for(const {f,dot,scale} of zone){
       const d=f.distanceToPoint(v),travel=dot*depth;
       const dist=d*scale;
       // smoothstep(t) / t <= 1.125. Leave enough room that the
       // displaced point cannot cross an almost parallel neighbour.
       if(d>=0&&travel<0)exit=Math.min(exit,d/(-travel*1.55));
       if(dist<nearest){
         nearest=dist;
         entry=d<0&&travel>0?-d/(travel*1.55):1;
       }
     }
     t=Math.min(t,(Math.abs(nearest)-radius-epsilon)/width,nearest>=0?exit:entry);
     if(t<=0){t=0;break}
   }
   if(t>=1)continue;
   if(!out){
     out=copies?{...s,geometry:g.clone()}:s;
     copies?.push(out);
     out.geometry.boundingBox=null;out.geometry.boundingSphere=null;
   }
   const {position,normal,color}=out.geometry.attributes;
   const f=t*t*(3-2*t);
   v.addScaledVector(n,f*depth);
   position.setXYZ(i,v.x,v.y,v.z);
   if(normal){
     v.fromBufferAttribute(normal,i).lerp(n,1-f);
     if(v.lengthSq()<1e-12)v.copy(n);
     v.normalize();normal.setXYZ(i,v.x,v.y,v.z);
   }
   // The fourth channel encodes the planar pigment weight, not opacity.
   if(color?.itemSize===4)color.setW(i,1-(1-color.getW(i))*f);
 }
 return out??s;
}
