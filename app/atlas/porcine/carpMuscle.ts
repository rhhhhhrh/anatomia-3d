import * as T from "three";

// Raw Cyprinus carpio fillets (12), Skąlecki et al., table 4.
// https://journal.pan.olsztyn.pl/pdf-98470-31216?filename=31216.pdf#page=4
// A population colour reference, not a measurement of the mounted fish.
// D65 CIE L*a*b* -> XYZ -> linear sRGB. Do not decode linear values again.
export const filletLab=[50.86,13.60,-1.65] as const;
function neutral(){
 const [light,a,b]=filletLab;
 const f=(light+16)/116;
 const invert=(v:number)=>v>6/29?v**3:3*(6/29)**2*(v-4/29);
 const x=.95047*invert(f+a/500),y=invert(f),z=1.08883*invert(f-b/200);
 return new T.Color(
  3.2404542*x-1.5371385*y-.4985314*z,
  -.969266*x+1.8760108*y+.041556*z,
  .0556434*x-.2040259*y+1.0572252*z
 );
}

const fillet=neutral();
export const filletTint=()=>fillet.clone();

// Track the actual fitted lateral canal. This wider region of darker
// superficial muscle fades towards the cavity. All positions are in
// specimen units. The small diffuse shift also survives CPU fallback.
const {smoothstep:smooth,lerp}=T.MathUtils;
export function carpCourse(x:number){
 return 8.15+5.63*(1-smooth(x,-101,-73))+1.67*(1-smooth(x,-72,-22))
  -2.25*smooth(x,1,49)-10.4*smooth(x,37,139);
}

export function carpTissue(x:number,y:number,z:number,out:T.Color){
 const h=y-carpCourse(x);
 const flank=1-smooth(Math.abs(h),1.28,9.4);
 const breadth=32.1-25.3*smooth(x,0,142)-5.21*(1-smooth(x,-120,-70));
 const superficial=smooth(Math.abs(z),breadth-8.6,breadth-.53);
 const red=flank*superficial;
 const ivory=smooth(-h,4,35)*(.66+.34*smooth(x,-110,70));
 const gain=1.+.098*Math.sin(.093*x+.063*y-.087*z)+.077*Math.sin(.314*z+.044*y);
 return out.setRGB(
  lerp(fillet.r,.386,ivory)*(1-.227*red)*gain,
  lerp(fillet.g,.259,ivory)*(1-.57*red)*gain,
  lerp(fillet.b,.245,ivory)*(1-.589*red)*gain
 );
}
