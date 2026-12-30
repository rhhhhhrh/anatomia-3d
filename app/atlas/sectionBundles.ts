import type {sectionMaterial,tissueNoise,bundleBoundary} from "./sectionTissue";

type Material=ReturnType<typeof sectionMaterial>;
const sat=(x:number)=>x<0?0:x>1?1:x;
const soft=(x:number)=>{x=sat(x);return x*x*(3-2*x)};

// Model-space fascicles. The body of each bundle follows the exterior's
// reference direction. A second, shorter family fades into its neighbours.
// Thickness, splits and spacing are illustrative, not a reconstruction of
// individual muscle cells. Every pass owns its own reusable scratch sample.
export function fibreBundles(frame:Material,cardiac:boolean,noise:typeof tissueNoise,fascia:typeof bundleBoundary){
 const {axis,bendScale}=frame;
 // The long cross-axis of a myocardial ribbon is orthogonal to the fibre
 // and its transverse normal. Neither axis depends on the cutting plane.
 const len=Math.hypot(axis.x,axis.z)||1;
 const nx=-axis.z/len,nz=axis.x/len;
 const tx=axis.y*nz,ty=axis.z*nx-axis.x*nz,tz=-axis.y*nx;
 const frequency=cardiac?31:20;
 const aspect=cardiac?.535:.84;
 const lengthwise=cardiac?4.6:2.95;
 const sample={u:0,v:0,a:0,body:0,strand:0,rib:0,gap:0,fork:0,silver:0};
 return (x:number,y:number,z:number,sharpness:number,ribs=true)=>{
   let s=x,a=y,t=z,fan=0;
   if(cardiac){
     // Wind a curved sheet through the wall. Vary the inclination with
     // radial and axial position, including for an oblique cut. Keep
     // the reference fibre direction at the centre of the material.
     const d=x*x+z*z;
     fan=soft(8.4*(d+.74*y*y)-.105);
     const turn=1.39*d+fan*(.33*y+.32*x-.37*z);
     const cos=Math.cos(turn),sin=Math.sin(turn);
     const mx=x*cos+z*sin,mz=z*cos-x*sin;
     const h=(mx*axis.x+y*axis.y+mz*axis.z)*bendScale,x2=mx*mx*bendScale;
     const bx=mx+.24*h*x2+.26*h*mz,by=y-.18*x2+.23*h*mz,bz=mz+.04*x2+.29*h*mz;
     s=bx*nx+bz*nz;
     a=bx*axis.x+by*axis.y+bz*axis.z;
     t=bx*tx+by*ty+bz*tz;
   }
   const sway=noise(6.7*s+1.13,a*lengthwise-.84,t*5.9);
   const fold=noise(13*s+.23*sway,a*lengthwise*1.22,12.7*t+2.2);
   // Skeletal fibres keep a common long direction, but adjacent bundles
   // bow and compress by slightly different amounts.
   const weave=cardiac?fan:.44;
   const wrinkle=weave?weave*noise(8.7*s+.56,12.8*a-.83,14.2*t+.52*fold):0;
   const lace=weave?weave*noise(23*s-.15*fold,17*a-.4*wrinkle+2.4,16*t+4.3):0;
   const u=s+.021*sway+.008*fold+(cardiac?t*(.22*a+.51*t-.29*s):0)+.028*wrinkle+.009*lace;
   const v=t-.013*sway+.019*fold-.025*wrinkle+.019*lace;
   const body=noise(21.4*u+.3,1.05*lengthwise*a+.85,21.8*aspect*v);
   const strand=noise(55.2*u+.22*body,1.48*lengthwise*a+1.7,48.6*aspect*v-.16*fold);
   const boundary=fascia(frequency*u+.16*body+.046*strand,frequency*aspect*v-.16*body+.12*fold,sharpness);
   // A less frequent seam splits inside some of the broader bundles. Its
   // strength and direction vary continuously along the surrounding tissue.
   const split=noise(43*u+.39*body-.23*strand+1.2*wrinkle,1.39*lengthwise*a+.18*fold,35*aspect*v+2.72);
   const fork=soft(1-Math.abs(split)*(.61*sharpness+.64))*soft(.58+.82*fold+.61*body);
   sample.u=u;sample.v=v;sample.a=a;
   // Adjacent sheets meet at an oblique angle. Fade both the field
   // and the relief cues into this shorter family at the same crossing.
   const branch=fan*soft(.58+.97*fold+.61*sway-.38*wrinkle);
   const cross=branch?noise(42*s+13*t+.48*lace-.13*body,22*t-9*a+.6*fold,13*a-2.7):0;
   sample.body=body+.24*lace;sample.strand=strand+.86*branch*(cross-strand);
   const rib=ribs?noise(84*u+.43*strand,9.53*a-.77,(cardiac?35:78)*v+.31*body):0;
   const slip=branch&&ribs?noise(68*u-25*v+.32*cross,46*v+13*a-.32*strand,14*a+.18*body):0;
   sample.rib=rib+branch*(slip-rib);
   sample.gap=boundary*(cardiac?.14+.76*soft(.51+.72*sway-.46*body)*(1-.74*branch):.33+.67*soft(.52+.67*body-.34*fold+.38*lace));
   sample.fork=fork+branch*(soft(1-Math.abs(cross)*(.71*sharpness+.43))-fork);
   sample.silver=soft(.43+.76*fold-.42*sway+.53*strand);
   return sample;
 };
}
