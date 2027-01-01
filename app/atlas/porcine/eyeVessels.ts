import type * as T from "three";
import {line,type P} from "./eyeGeometry";

// Tint the bed immediately below the actual curved vessels. At arm's
// length a branch can be narrower than a pixel. Its softer colour stays
// with the supporting tissue in both renderers, including on later cuts.
export function vesselBed(){
 const paths:{points:P[];radius:number;taper:number}[]=[];
 function tube(points:P[],radius:number,sides:number,taper:number){
   paths.push({points,radius,taper});
   return line(points,radius,sides,taper);
 }
 function shade(g:T.BufferGeometry){
   const {position:p,color:c}=g.attributes;
   const strength=new Float32Array(p.count);
   // A small temporary index of vertices, in the eye's native frame.
   // One pass over both sets of paths also colours the two seam copies
   // identically. Overlaps take the strongest contribution only.
   const n=26,cell=(v:number)=>Math.max(0,Math.min(n-1,Math.floor(v*10+13)));
   const first=new Int32Array(n**3).fill(-1),next=new Int32Array(p.count);
   for(let i=0;i<p.count;i++){
     const k=cell(p.getX(i))+n*(cell(p.getY(i))+n*cell(p.getZ(i)));
     next[i]=first[k];first[k]=i;
   }
   for(const {points,radius,taper} of paths)for(let j=1;j<points.length;j++){
     const [x,y,z]=points[j-1],[u,v,w]=points[j];
     const dx=u-x,dy=v-y,dz=w-z,inv=1/Math.max(1e-12,dx*dx+dy*dy+dz*dz);
     const width=radius*(1-taper*(j-.5)/(points.length-1));
     const r=.032+Math.min(.065,width*7.4),scale=1/(r*r);
     const amount=width/(width+.0026);
     const loX=cell(Math.min(x,u)-r),hiX=cell(Math.max(x,u)+r);
     const loY=cell(Math.min(y,v)-r),hiY=cell(Math.max(y,v)+r);
     const loZ=cell(Math.min(z,w)-r),hiZ=cell(Math.max(z,w)+r);
     for(let a=loZ;a<=hiZ;a++)for(let b=loY;b<=hiY;b++)for(let d=loX;d<=hiX;d++){
       for(let i=first[d+n*(b+n*a)];i!==-1;i=next[i]){
         let s=p.getX(i)-x,t=p.getY(i)-y,h=p.getZ(i)-z;
         const f=Math.max(0,Math.min(1,inv*(s*dx+t*dy+h*dz)));
         s-=f*dx;t-=f*dy;h-=f*dz;
         const falloff=1-(s*s+t*t+h*h)*scale;
         if(falloff>0)strength[i]=Math.max(strength[i],amount*falloff*falloff);
       }
     }
   }
   for(let i=0;i<p.count;i++){
     const t=strength[i];
     if(t>0)c.setXYZ(i,c.getX(i)*(1-.18*t),c.getY(i)*(1-.59*t),c.getZ(i)*(1-.53*t));
   }
 }
 return {tube,shade};
}
