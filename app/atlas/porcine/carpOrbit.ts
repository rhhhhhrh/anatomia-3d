import * as T from "three";
import type {headWidth} from "./carpContact";

const {abs,sign,max,sqrt,hypot}=Math;
const {clamp,smoothstep}=T.MathUtils;
type Width=NonNullable<ReturnType<typeof headWidth>>;

// Original loft centre and radii, mounted transverse radii and extent
// on the photograph. The three nested closed solids are independent,
// with a common optical axis and a rolled intersection at each rim.
const socket=[-155,2,17.8,9.4,9.1,7.81,6.12,42.8] as const;
const iris=[-155.6,2.2,22.1,7.65,7.5,4.93,3.92,24.8] as const;
const pupil=[-156.3,2.28,24.32,4.92,4.95,2.46,1.94,12.02] as const;

function polar(zone:number,x:number,y:number){
 const layer=zone>.5?pupil:zone<-.5?socket:iris;
 const u=(x-layer[0])/layer[3],v=(y-layer[1])/layer[4];
 return {u,v,layer};
}

export function orbitalSample(zone:number,x:number,y:number){
 const {u,v,layer}=polar(zone,x,y);
 const span=8*layer[7];
 return [368-span*u,2272-span*v] as const;
}

export function orbit(zone:number,x:number,y:number,z:number,width:Width,revision:1|2=2){
 const {u,v,layer}=polar(zone,x,y);
 const legacy=revision===1;
 const t=u*layer[5]*(legacy?1:zone<-.5?.87:.962),h=v*layer[6]*(legacy?1:1.033);
 const tx=legacy?-155.29+t+.11*h:-154.16+t+.029*h;
 const ty=legacy?.56+h-.057*t:1.397+h-.011*t;
 const a=width(x,y),b=width(tx,ty);
 if(a===undefined||b===undefined)return;
 // Invert only the previously applied height offset to determine
 // which hemisphere the point came from. The area and orientation of
 // a region come from its own original profile rather than a pixel mask.
 const rho=clamp(u*u+v*v,0,1);
 const outer=22.1+(abs(z)-a+.52+.002*((x+155)**2+(y-2)**2))/.814;
 const axis=sign(outer-layer[2])*sqrt(max(0,1-rho));
 const r=hypot(t,h*1.25);
 const edge=1-smoothstep(axis,0,.36);
 const apex=zone>.5?1.86:zone<-.5?1.527:1.73;
 const dip=zone<-.5?.027:.036;
 const roll=zone<-.5?.49:zone>.5?.121:.229;
 const front=legacy?apex-dip*r*r-roll*edge:
  apex+.094-(zone<-.5?.028:.026)*r*r-roll*edge*.67;
 const clearance=zone<-.5?4.73:zone>.5?1.94:3.65;
 const profile=axis>=0?front:front+clearance*axis;
 return [tx,ty,sign(z)*(b+profile)] as const;
}

// The aperture and its raised margin stay on the physical head. Keep
// both embedded poles, so highlights roll over the little tube.
export function olfactory(x:number,y:number,z:number,width:Width,revision:1|2=2){
 const u=x+166.75,v=y-4;
 const tx=revision===1?-167.04+u*1.81:-166.57+u*1.53;
 const ty=revision===1?1.83+v*1.94-.24*u:2.31+v*2.46-.26*u;
 const a=width(x,y),b=width(tx,ty);
 if(a===undefined||b===undefined)return;
 const rise=(abs(z)-a)*(revision===1?1.79:1.56);
 return [tx,ty,sign(z)*(b+rise)] as const;
}
