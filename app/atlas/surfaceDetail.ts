import * as T from "three";
import type {Part} from "./catalog";
import {profile,type Tissue} from "./appearance";
import {fibreDirection} from "./tissueFinish";
import {softenAorticLip} from "./vesselLip";
import {softenVesselJoin} from "./vesselJoin";
import {heartLobes} from "./heartLobes";
import {epicardialContact} from "./epicardium";
import {detailMesh,type DetailOptions,type GeometryFinish} from "./refineSurface";

export type {DetailOptions} from "./refineSurface";

// Native-space scales for the teaching material. The mesh carries the broad
// relief, and the existing surface shader supplies sub-triangle fine grain.
// Each pair is a height limit and the period of the larger 3D variations.
const finish:Record<Tissue,readonly [number,number]>={
 bone:[.14,3.7],cartilage:[.035,4.1],muscle:[.17,3.9],heart:[.19,4.2],
 vessel:[.036,2.7],lung:[.19,4.4],organ:[.11,5.1],brain:[.075,4.1],
 iris:[0,1],skin:[.12,3.4],scale:[.093,3.5],feather:[.046,4.4],
 shell:[.046,2.6],membrane:[.014,3.7],worm:[.084,3.5]
};
const saturate=(x:number)=>Math.max(0,Math.min(1,x));
const ramp=(x:number)=>x*x*(3-2*x);
const mix=(x:number,y:number,k:number)=>x+(y-x)*k;
function hash(i:number){
 let x=Math.imul(i^(i>>>16),0x7feb352d);
 x=Math.imul(x^(x>>>15),0x846ca68b);
 return ((x^(x>>>16))>>>0)/2147483648-1;
}
function field(x:number,y:number,z:number){
 const a=Math.floor(x),b=Math.floor(y),c=Math.floor(z);
 const i=Math.imul(a,73856093)+Math.imul(b,19349663)+Math.imul(c,83492791);
 const sx=ramp(x-a),sy=ramp(y-b),sz=ramp(z-c);
 const u=73856093,v=19349663,w=83492791;
 return mix(mix(mix(hash(i),hash(i+u),sx),mix(hash(i+v),hash(i+v+u),sx),sy),
   mix(mix(hash(i+w),hash(i+w+u),sx),mix(hash(i+w+v),hash(i+w+v+u),sx),sy),sz);
}

function tissueField(part:Part,vessels?:readonly T.BufferGeometry[]):GeometryFinish|undefined{
 const {tissue}=profile(part);
 const [height,spacing]=finish[tissue];
 if(!height)return;
 const small=Math.min(...part.size),long=Math.max(...part.size);
 const chamber=part.id==="ventricle-l"||part.id==="ventricle-r";
 const amplitude=Math.min(chamber?.074:height,long*.0027,small*.006);
 if(!(amplitude>0))return;
 const scale=1/Math.min(spacing,long*.083,small*.24);
 const axis=new T.Vector3().fromArray(fibreDirection(part)).normalize();
 const across=new T.Vector3(Math.abs(axis.x)<.9?1:0,0,Math.abs(axis.x)<.9?0:1)
   .projectOnPlane(axis).normalize();
 const depth=new T.Vector3().crossVectors(axis,across);
 const stretch=tissue==="muscle"?.15:tissue==="heart"?.48:tissue==="vessel"?.42:1;
 const lift=chamber?.062:tissue==="vessel"?.13:tissue==="membrane"?.055:Math.min(.72,small*.018);
 return {
   maxLift:lift,alignCharts:part.source==="bp3d",
   field(g){
     const contact=part.id==="heart"&&vessels?epicardialContact(g,vessels):undefined;
     const colour=g.getAttribute("color"),wild=g.getAttribute("atlasWild");
     return (p,i)=>{
       const x=scale*p.dot(across),y=scale*p.dot(axis)*stretch,z=scale*p.dot(depth);
       const coarse=field(.69*x+.48*z,.87*y-.32*x,.76*z-.31*y);
       const grain=field(x*1.76+coarse*.26+.37,y*1.93-.24,z*1.82+.79);
       let h=.78*coarse+.38*grain;
       if(chamber){
         // Short, interleaved ridges on the inner lining follow the long
         // fibres. Preserve the clearance budget at the original wall.
         const u=x+.27*coarse+.18*grain,w=z+.16*coarse;
         const ridge=field(1.65*u+.2*y,.61*y+.16*w,1.84*w-.25*y);
         const fold=1-ramp(saturate(2.06*Math.abs(ridge-.12*coarse)));
         h=.59*coarse+.29*grain+.85*(fold-.5);
       }else if(tissue==="heart"&&colour){
         // This mask comes from integrating the actual neighbouring vessels
         // in sculptEpicardium. Raise just the warm shoulders of that field.
         const pad=saturate((colour.getY(i)/Math.max(.012,colour.getX(i))-1)*.72);
         const base=ramp(pad);
         const fold=base>0?heartLobes(p.x,p.y,p.z):0;
         // Volume lives in the same shell used for picking and recuts.
         // The shared clearance limiter still protects thin triangles.
         h=.71*h+base*(.55+2.18*fold+.66*coarse);
       }else if(tissue==="bone")h=.78*h-.35*ramp(saturate((-grain-.29)*2));
       else if(tissue==="feather"&&wild&&wild.getW(i)>.5){
         const t=Math.abs(wild.getZ(i));
         h=.32*h+.66*(1-ramp(saturate(t*4.5)));
       }else if(tissue==="scale"&&wild&&wild.getW(i)>.5){
         const u=wild.getX(i),v=wild.getY(i),radius=Math.hypot((u+.096)*.94,v);
         h=.28*h+.72*(1-ramp(saturate(Math.abs(radius-.841)*6)))*saturate(u+.55);
       }
       return amplitude*h+(contact?.[i]??0);
     };
   }
 };
}

/** Fresh, physically tessellated display geometry for an atlas part.
 * budget limits final triangles. For a clipped mesh pass the same budget
 * and referenceFaces as the whole specimen. Inherited cut edges stay fixed.
 * Unsupported or unsafe geometry returns undefined, leaving the source intact. */
export function detailSurface(source:T.BufferGeometry,part:Part,options:DetailOptions & {vessels?:readonly T.BufferGeometry[]}={}){
 const shape=tissueField(part,options.vessels);
 if(!shape)return;
 const display=detailMesh(source,{referenceFaces:part.triangles,...options},shape);
 if(display&&!options.plane){
   softenAorticLip(display,part);
   softenVesselJoin(display,part);
 }
 return display;
}
