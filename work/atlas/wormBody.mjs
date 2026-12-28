import {CatmullRomCurve3,Vector3} from "three";
import {bell,loft,patch,profile,smooth} from "./wormGeometry.mjs";
import {describe,merge} from "./mesh.mjs";

const {PI,cos,sin,abs,min}=Math;
// One mature L. terrestris example: 132 true segments. Segment 1 is the
// peristomium. Neither the prostomium nor the terminal pygidium counts.
export const wormSegments=132;
const curve=new CatmullRomCurve3([
  [-77,-10,0],[-67,-5,1],[-49,16,2],[-34,19,2.6],[-18,11,2],
  [-3,-8,-1],[13,-20,-3],[30,-19,-3.4],[46,-7,-1],[61,5,2],[76,3,1],
].map(p=>new Vector3(...p)));
const radii=profile([
  [0,2.25,2.43],[1,3.36,3.39],[4,4.47,4.43],[10,4.93,4.89],[22,4.73,4.75],
  [31,4.55,4.58],[37,4.48,4.56],[44,4.31,4.35],[57,4.69,4.60],[70,4.26,4.42],
  [91,4.07,4.36],[106,3.88,4.27],[120,3.19,4.19],[127,2.36,3.98],[132,.94,1.91],
]);
function frame(q){
  // Slightly longer segments near the front. The local dorsal vector always
  // points upwards despite the wave in the midline.
  const t=q/wormSegments,along=t+.115*t*(1-t);
  const pos=curve.getPointAt(along),axis=curve.getTangentAt(along);
  const top=new Vector3(-axis.y,axis.x,0).normalize();
  const near=new Vector3().crossVectors(axis,top);
  const [height,width]=radii(q);
  const at=(x,y,z,tone=1)=>[
    pos.x+x*axis.x+y*top.x+z*near.x,
    pos.y+x*axis.y+y*top.y+z*near.y,
    pos.z+x*axis.z+y*top.z+z*near.z,tone,
  ];
  function skin(a,extra=0,along=0,brightness){
    const dorsal=cos(a),ventral=smooth(-dorsal);
    const groove=(.5+.5*cos(q*2*PI))**4;
    const r=1-.055*groove+.009*sin(5*a+.33*q)+.008*cos(3*a-.09*q);
    const y=(height*r+extra)*dorsal*(1-.035*ventral),z=(width*r+extra)*sin(a);
    const pigment=.66+.32*ventral+.075*sin(a)**2-.16*bell(1-dorsal,.032);
    const sheen=.19*bell(dorsal-.46,.13)+.058*bell(dorsal+.37,.17);
    const tone=(pigment+sheen)*(.99-.30*groove+.025*cos(2*PI*(q-.22))+.018*sin(6.1*q+5*a));
    return at(along,y,z,brightness??tone);
  }
  return {at,skin};
}

function rings(start,end){
  const rows=(end-start)*10;
  let f;
  return loft(rows+4,34,(t,a)=>{
    const i=Math.round(t*(rows+4))-2;
    if(a===0)f=frame(Math.max(start,min(end,start+i/10)));
    if(i===-2||i===rows+2)return f.at(0,0,0,.53);
    if(i<0||i>rows)return f.skin(a,-.13,0,.54);
    return f.skin(a);
  });
}
function smallEnd(q,offset,y,rx,ry,rz,tone){
  const {at}=frame(q);
  return loft(22,28,(t,a)=>at(offset-rx*cos(PI*t),y+ry*sin(PI*t)*cos(a),rz*sin(PI*t)*sin(a),tone));
}

// Saddle-shaped secretory band, spanning the dorsal and lateral surfaces
// of segments 32–37. The ventral surface remains visibly segmented.
function extra(q,a){
  const edge=smooth(min(q-31,37-q)/.84)*smooth((2.28-abs(a))/.33);
  return edge*(.86+.12*cos(a)+.23*(.5+.5*cos(2*PI*q))**4);
}
function saddle(){
  let f;
  return patch(72,56,(u,v,side)=>{
    const q=31+6*u,a=(2*v-1)*2.28;
    if(v===0)f=frame(q);
    const h=extra(q,a),rim=bell(abs(a)-2,.112)*smooth(min(u,1-u)*6);
    return f.skin(a,side===1?.027+h+.095*rim:-.13,0,.91+.066*rim+.05*bell(cos(a)-.4,.18)-.06*cos(a)+.018*sin(q*PI*2));
  });
}

// Four small pairs, magnified separately in the transverse view.
const angles=[1.77,1.87,2.52,2.62];
function chaetae(first=1,end=wormSegments){
  const parts=[];
  for(let k=first;k<end;k++){
    const q=k+.53,f=frame(q);
    for(const sign of [-1,1])for(const angle of angles){
      const a=angle*sign;
      parts.push(loft(4,5,(t,p)=>{
        const r=.056*sin(PI*t)**.7*(1.25-.53*t);
        return f.skin(a+sin(p)*r/4,extra(q,a)-.09+.44*t,.17*t*t+cos(p)*r,.96);
      }));
    }
  }
  return parts;
}

// At full body scale each bristle is smaller than one thumbnail pixel.
// Use the same four pairs from the segment at the label instead of
// changing the thickness, count or length in the actual specimen.
export function bristleDetail(part){
  const detail={...part,...merge(chaetae(82,83)),ao:undefined};
  describe(detail);
  return detail;
}

export function external(add){
  const group="overview";
  add("prostomium","口前叶","Prostomium",group,"#cb7965",
    [smallEnd(0,-.53,1.02,1.92,1.25,1.86,.88)],frame(0).at(-2.03,1.24,.86));
  add("mouth","口","Mouth",group,"#572f39",
    [smallEnd(0,-.22,-1.02,.58,.92,2,.84)],frame(0).at(-.53,-1.15,1.08));
  add("first","围口节","Peristomium",group,"#d8826d",[rings(0,1)],frame(.53).skin(1.6));
  add("anterior","环带前体节","Preclitellar segments",group,"#d37b70",[rings(1,31)],frame(15.5).skin(1.48));
  add("clitellum","环带","Clitellum",group,"#eda778",[saddle()],frame(34.5).skin(1.29,1));
  add("trunk","体节与节间沟","Segments and intersegmental grooves",group,"#d8837a",
    [rings(31,105)],frame(70.5).skin(1.56));
  add("bristles","体表刚毛","Surface chaetae",group,"#e1ba83",chaetae(),frame(82.53).skin(2.62,.29));
  add("tail","扁平尾段","Flattened posterior region",group,"#dc897a",
    [rings(105,132),smallEnd(132,.14,0,.95,.92,1.88,.87)],frame(117.5).skin(1.59));
  add("anus","肛门","Anus",group,"#613747",
    [smallEnd(132,1.15,0,.38,.60,1.02,.92)],frame(132).at(1.37,0,.61));
}
