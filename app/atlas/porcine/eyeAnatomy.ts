import * as T from "three";
import {mergeVertices} from "three/addons/utils/BufferGeometryUtils.js";
import {mottle} from "./eyeFinish";
import {add,border,line,merge,point,polar,randomSequence,seam,sheet,shell,smooth,tint,tone,turn,type Materials,type P} from "./eyeGeometry";

const {PI,cos,sin,pow}=Math;
export const rimAngle=-.53;
const latitude=(front:boolean,a:number,t:number)=>T.MathUtils.lerp(seam(a),front?border(a):-PI/2+.00015,t);

function white(a:number,b:number,[x,y,z]:P){
 const bed=mottle(x*4.7,y*5.1,z*4.2),warm=mottle(x*8.4,y*7.2,z*6.3);
 const fibre=mottle(x*15+bed*.47,y*13.4,z*6+warm*.64);
 const distance=border(a)-b;
 const limbus=smooth(1-(distance+.013*fibre)/.115);
 const stain=smooth(1-distance/.35)*smooth(.53+.76*warm+.41*bed);
 const layer=mottle(x*31+fibre*.48,y*24,z*14+bed*.43);
 const light=.851+.077*bed+.097*fibre+.057*layer+.046*tone(a,b)*cos(b);
 return tint(0xdacdbd,light)
   .lerp(tint(0xb66860),.14+.086*warm+.048*fibre)
   .lerp(tint(0x6e5145),stain*.53).lerp(tint(0x514840),limbus*.81);
}

/** Each half has an outer coat, exposed thickness and a pigmented
 * inner surface. All loops meet on the same slightly uneven meridian. */
export function wall(group:T.Group,m:Materials,front:boolean){
 const sign=front?1:-1;
 const face=(a:number,t:number)=>shell(a,latitude(front,a,t));
 const ext=add(group,sheet(224,48,face,(a,t,p)=>white(a,latitude(front,a,t),p),!front),m.sclera,"sclera");
 const lining=add(group,sheet(224,42,(a,t)=>shell(a,latitude(front,a,t),.94),
  (a,t)=>tint(0x39211e,.83+(tone(a,t)*.37+cos(8*a+t*14)*.07)*(front?1:1-t)),front),m.choroid,"choroid");
 const cut=add(group,sheet(224,12,(a,t)=>{
  const relief=sin(PI*t)*(.0043+.0017*tone(a,t*.7)+.002*sin(a*59));
  return shell(a,seam(a)-sign*relief,1-.06*t);
 },(a,t)=>tint(0xe9dabe,.91+.10*tone(a,t)+sin(56*a+t*5)*.085).lerp(tint(0x703a30),smooth((t-.83)/.17)),front),m.edge,"sclera");
 const vascular=add(group,sheet(224,5,(a,t)=>shell(a,seam(a)-sign*.003*sin(PI*t),.94-.021*t),
  (a,t)=>tint(0x55352e,.85+.25*tone(a,t)+.12*cos(a*39)),front),m.choroid,"choroid");
 return [ext,lining,cut,vascular];
}

// Filter only the azimuthal component of the very tight iris pleats.
// The pupil, folds, capsule-facing boundary and triangle positions stay put.
export function finishIris(g:T.BufferGeometry,steps=448){
 const p=g.attributes.position,n=g.attributes.normal,source=n.array.slice();
 const a=new T.Vector3(),b=new T.Vector3(),tmp=new T.Vector3();
 for(let j=0;j<p.count;j+=steps+1)for(let i=0;i<=steps;i++){
   const k=j+i;
   a.fromArray(source,3*k);
   b.copy(a).multiplyScalar(2);
   for(const offset of [-2,-1,1,2]){
     const at=j+(i+offset+steps)%steps;
     b.addScaledVector(tmp.fromArray(source,3*at),Math.abs(offset)===1?2:1);
   }
   const blend=.77+.17*mottle(21*p.getX(k),21*p.getY(k),8*p.getZ(k));
   a.lerp(b.normalize(),blend).normalize();
   n.setXYZ(k,a.x,a.y,a.z);
 }
}

export function anterior(group:T.Group,m:Materials){
 // The elliptical, convex cornea meets the limbus, with a shallow,
 // optically clear space between its posterior surface and the iris.
 const cornea=add(group,sheet(224,40,(a,t)=>{
   const [x,y,z]=shell(a,border(a));
   const radius=1-t*.99997;
   return [x*radius,y*radius,z+(1.044-z)*(1-radius**2.25)];
 }),m.cornea,"cornea");
 cornea.renderOrder=9;
 const iris=(a:number,t:number):P=>{
  const r=.195+.381*t+.006*cos(9*a+t*3)+.013*sin(19*a)*t**3;
  const fold=.006*sin(a*105+sin(a*17+5*t)*2)+.002*cos(211*a+17*t);
  return polar(a,r,.705-.025*t+fold+.024*sin(PI*t),1-.075*t);
 };
 const irisFace=sheet(448,38,iris,(a,t)=>{
  const x=cos(a),y=sin(a);
  const patch=mottle(x*8,y*8,t*3.3),band=mottle(19*x+t,19*y,t*3.5);
  const fibres=mottle(32*x+.6*band,32*y-.9*patch,t*4.2);
  const border=.32+.072*patch+.039*band;
  const ridge=smooth(1-Math.abs(t-border)*12);
  const light=.86+.29*patch+.48*fibres+.26*band+.079*sin(103*a+4*t+3*sin(9*a));
  return tint(0x805437,light).lerp(tint(0xb1814c),.17*ridge+.095*(1+fibres))
    .lerp(tint(0x382116),.17+.12*patch)
    .lerp(tint(0x171211),smooth(1-t*8)+smooth((t-.65+.04*band)/.33));
 },true);
 finishIris(irisFace);
 add(group,irisFace,m.iris,"iris");
 // A genuine pupil opening, a rolled pigment border, folded ciliary ring
 // and fine suspensory strands. No image of a pupil covers the aperture.
 add(group,sheet(256,6,(a,t)=>{
  const [x,y,z]=iris(a,0);
  return [x*(1-.03*sin(t*PI)),y*(1-.03*sin(t*PI)),z-.03*t];
 },()=>tint(0x251c16)),m.ciliary,"iris");
 add(group,sheet(504,34,(a,t)=>{
  const folds=pow(.5+.5*sin(64*a+sin(a*9)*.95+t*.61+sin(a*25+t*3)*.4),1.75)*sin(t*PI)*(1+.33*tone(a,t));
  const r=.477+t*.336+.019*tone(a,t*.4)-.028*folds;
  return polar(a,r,.535-.12*t-.056*folds+.054*cos(t*PI)+.017*tone(a,t*.5),.935);
 },(a,t)=>tint(0x46251b,.82+.46*sin(64*a+.95*sin(9*a)+t*.61+sin(25*a+t*3)*.4)+.29*tone(a,t)),false),m.ciliary,"ciliary");
 const fibres=[];
 for(let i=0;i<92;i++){
   const a=i*turn/92;
   fibres.push(line([polar(a,.42,.433+.016*cos(14*a)),polar(a+.005,.469,.479),polar(a+.014,.53,.516,.94)],.0019,4,.15));
 }
 const strands=add(group,merge(fibres),m.zonule,"ciliary");
 return strands;
}

const discX=.135,discY=-.163;
const eyeFloor=(x:number,y:number,r=.917)=>-.953*Math.sqrt(Math.max(.0001,r*r-x*x-y*y/.965**2));
export function posterior(group:T.Group,m:Materials){
 const layer=(a:number,t:number,amount:number):P=>{
  const b=latitude(false,a,t),weight=smooth(1-t/.6);
  const radial=.919-.002*sin(21*a+13*t)*weight-.002*tone(a,t)*weight;
  const [x,y,z]=shell(a,b,radial);
  // Lift the free margin, with a bending front that dies away smoothly
  // before reaching the attached region and the optic disc.
  const patch=smooth((cos(a-1.87)-.56)/.405);
  const fold=amount*patch*smooth(1-t/.61);
  const bend=fold*(.5+.046*sin(13*a+6*t));
  return [x*(1-bend*.69),y*(1-bend)+fold*.07*cos(11*t),z+fold*(.28+.058*sin(a*11))];
 };
 const colour=(a:number,t:number,[x,y,z]:P)=>{
   const bed=mottle(x*4.7,y*5.3,z*3.6),film=mottle(x*14.8,y*15.4,z*12.7);
   const fall=.57+.39*smooth(t*2.75);
   const radial=(.114*tone(a,t)+.042*sin(a*53+8*t))*(1-t);
   return tint(0x97584a,fall*(.89+.16*bed+radial+.083*film))
     .lerp(tint(0xc1a687),.182+.109*bed+.057*film);
 };
 const lining=add(group,sheet(224,62,(a,t)=>layer(a,t,0),colour),m.retina,"retina");
 const lifted=sheet(224,62,(a,t)=>layer(a,t,1));
 const liftedXYZ=lifted.attributes.position.array.slice();lifted.dispose();
 const baseXYZ=lining.geometry.attributes.position.array.slice();
 const back=add(group,sheet(128,20,(a,t)=>{
  const dx=.119*(1-t*.999),dy=.073*(1-t*.999);
  const x=discX+dx*cos(a),y=discY+dy*sin(a);
  return [x,y,eyeFloor(x,y,.895)+.005*sin(5*a)*(1-t)];
 },(a,t)=>tint(0xe6bd92,.84+.09*tone(a,t)).lerp(tint(0x99564c),.22*(1-t))),m.disc,"disc");
 back.renderOrder=1;
 const vessels:T.BufferGeometry[]=[],capillaries:T.BufferGeometry[]=[];
 const rnd=randomSequence(2256);
 // A few large retinal trunks branch along the curving fundus and lie
 // on it, not in the screen plane. They are representative, not a map.
 for(const [heading,len,sweep] of [[.44,.84,.54],[2.79,.92,-.27],[-1.54,.69,-.25],[-.33,.72,-.18],[-2.96,.88,.5],[.96,.62,-.14]]){
  const at=(t:number,side=0,wave=0):P=>{
   const a=heading+sweep*t+.044*sin(7*t+heading)+wave;
   let x=discX+len*t*cos(a)-side*sin(a);
   let y=discY+len*t*sin(a)+side*cos(a);
   const d=Math.hypot(x,y/.965);
   if(d>.8){const c=(.8+.097*Math.tanh((d-.8)/.097))/d;x*=c;y*=c}
   const r=.913-.023*(1-smooth((t-.05)/.14));
   return [x,y,eyeFloor(x,y,r)+.004];
  };
  const pts=Array.from({length:17},(_,i)=>at(i/16));
  vessels.push(line(pts,.0105,6,.88));
  for(let i=0;i<6;i++){
   const root=.19+.092*i,side=(i%2?1:-1)*(.075+.11*rnd());
   const path=Array.from({length:9},(_,j)=>{
    const t=j/8;return at(root+.234*t,side*t+.009*sin(8*t),.024*t*sin(10*t+root));
   });
   capillaries.push(line(path,.0047,5,.84));
  }
 }
 const vesselsOnSheet=[add(group,merge(vessels),m.artery,"retina"),
  add(group,merge(capillaries),m.retinal,"retina")].map(mesh=>{
   const p=mesh.geometry.attributes.position,flat=new Float32Array(p.array),raised=new Float32Array(p.array);
   for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i)/.965,z=p.getZ(i)/.953;
    const a=Math.atan2(y,x),b=Math.atan2(z,Math.hypot(x,y));
    const t=T.MathUtils.clamp((seam(a)-b)/(seam(a)+PI/2),0,1);
    const base=layer(a,t,0),fold=layer(a,t,1);
    for(let axis=0;axis<3;axis++)raised[3*i+axis]+=fold[axis]-base[axis];
   }
   return {lining:mesh,liftedXYZ:raised,baseXYZ:flat};
 });
 return {lining,liftedXYZ,baseXYZ,vesselsOnSheet};
}

/** Fine vessels embedded in the outer coat, with compressed branching at
 * the anterior boundary. Keep the free margin of the shell clear. */
export function conjunctiva(front:T.Group,rear:T.Group,m:Materials){
 const rnd=randomSequence(8793);
 // A shared set of vessels crosses the equator before the two halves
 // part. Each path on either side ends at its own physical cut margin.
 const veins=Array.from({length:16},(_,i)=>({a:(i+rnd()*.9)*turn/16,w:.0029+.0033*rnd(),tilt:(rnd()-.5)*.57}));
 for(const [g,sign] of [[front,1],[rear,-1]] as const){
   const a:T.BufferGeometry[]=[],b:T.BufferGeometry[]=[];
   for(const [i,vein] of veins.entries()){
    const {a:angle,w,tilt}=vein;
    const reach=sign>0?(.34+rnd()*.59)*border(angle):.32+.7*rnd();
    const curve=(rnd()-.5)*.52;
    const at=(t:number,off=0):P=>{
     const az=angle+tilt*sign*t+curve*t*t+.017*sin(16*t+i)*t+.01*sin(37*t)+off;
     const lat=Math.min(border(az)-.035,seam(az)+sign*t*(reach+.019*sin(11*t+i)));
     return shell(az,lat,1.00061);
    };
    a.push(line(Array.from({length:21},(_,j)=>at(j/20)),w,5,.93));
    for(let k=0;k<5;k++){
     const f=.08+.128*k+.055*rnd(),offset=(rnd()*.14+.037)*(k%2?1:-1);
     const len=.11+.2*rnd();
     const fork=(t:number,o=0)=>at(f+t*len,offset*t+.011*sin(t*9.8)+o);
     b.push(line(Array.from({length:9},(_,j)=>fork(j/8)),w*(.7-f*.35),4,.93));
     if(rnd()>.28)b.push(line(Array.from({length:8},(_,j)=>fork(.41+.08*j,j*.0092+.005*sin(2*j))),w*.37,4,.94));
    }
   }
   add(g,merge(a),m.vein,"sclera");
   add(g,merge(b),m.capillary,"sclera");
 }
}

// Keep the attachment bed outside the inner coat even at the roots
// of the nerve and the deepest concavities of individual lobules.
function outside(g:T.BufferGeometry){
 const p=g.attributes.position;
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
  const r=Math.hypot(x,y/.965,z/.953);
  if(r<.997)p.setXYZ(i,.997*x/r,.997*y/r,.997*z/r);
 }
 g.computeVertexNormals();
}
export function attachments(rear:T.Group,m:Materials){
 const random=randomSequence(8765);
 for(const [a0,width,end] of [[.68,.19,-.245],[2.1,.15,-.32],[3.4,.23,-.24],[4.96,.172,-.38]]){
  const g=sheet(36,44,(u,t)=>{
   const b=end-t*.91+.049*sin(u*3)*pow(1-t,6);
   const w=width*(.79+.28*t);
   const a=a0+w*cos(u)+t*.18+.04*sin(t*6.3);
   return shell(a,b,1.023+.029*t+.028*sin(u)*(.45+.9*t)+.004*sin(cos(u)*37+t*4));
  },(u,t)=>{
   const fibres=.12*cos(cos(u)*51+t*4)+.1*cos(cos(u)*28+.65*sin(t*9));
   return tint(0x97594d,.9+fibres+.085*sin(10*t+u)).lerp(tint(0xd3b499),smooth(1-t*2.1)*.94);
  });
  add(rear,g,m.muscle,"muscle");
 }
 // All 95 islands keep their original centres. Diffuse values used to
 // consume one draw per (duplicated) UV vertex; separate the placement
 // sequence from mesh density so saved cuts still meet the same bed.
 const lobules:T.BufferGeometry[]=[];
 const initial=new T.IcosahedronGeometry(1,4);
 initial.deleteAttribute("normal");initial.deleteAttribute("uv");
 const seed=mergeVertices(initial,1e-5);
 initial.dispose();
 const count=seed.attributes.position.count,indices=seed.index!.count;
 const pale=tint(0xe1bd87),amber=tint(0xc88854),rim=tint(0xf5e0b4);
 for(let i=0;i<95;i++){
  const a=i*turn/95+random()*.074,b=-(.52+.87*random());
  const s=(.064+random()*.086)*(.91+.26*cos(4*a));
  const phase=turn*random(),pocket=random();
  for(let k=2;k<140;k++)random();
  const g=seed.clone();
  const p=g.attributes.position,color=new Float32Array(count*3),base=new T.Color();
  const [x0,y0,z0]=shell(a,b,1.031);
  for(let j=0;j<p.count;j++){
   const x=p.getX(j),y=p.getY(j),z=p.getZ(j);
   const fold=sin(x*3.6+y+z+.45*phase)*cos(y*4.6-z+phase);
   const grain=mottle(x*1.61+phase,y*1.8+6*pocket,z*1.15);
   const vari=1+.092*fold+.047*sin(z*5.2+x+phase)+.035*grain;
   // Compress the hidden bed, retaining a positive thickness within
   // the outer coat. A flat clamped back can fold through itself.
   const d=z*vari*s*.437;
   const dz=d<-.021?-.021-.011*(1-Math.exp((d+.021)/.011)):d;
   p.setXYZ(j,x*vari*s,y*vari*s*1.07,dz);
   const sheen=mottle(x*3.27+2*phase,y*3.36+3*pocket,z*3.13);
   const bed=.65+.28*smooth(.62+z*.57)+.057*grain+.041*sheen;
   base.copy(pale).lerp(amber,.13+.24*pocket+.066*grain)
    .lerp(rim,.067+.091*smooth(.21+grain*.72)).multiplyScalar(bed).toArray(color,j*3);
  }
  g.setAttribute("color",new T.BufferAttribute(color,3));
  g.rotateY(PI/2-b);g.rotateZ(a);g.translate(x0,y0,z0);
  outside(g);lobules.push(g);
 }
 seed.dispose();
 const bed=merge(lobules);
 bed.userData.island={count,indices};
 add(rear,bed,m.fat,"fat");
 const axis=new T.CatmullRomCurve3([
  point([discX,discY,-.937]),point([.19,-.17,-1.014]),point([.47,-.148,-1.081]),
  point([.96,-.11,-1.075]),point([1.31,-.058,-1.021])]);
 const nerve=new T.TubeGeometry(axis,50,.115,34,false);
 const col=[],p=nerve.attributes.position;
 for(let i=0;i<p.count;i++){
  const u=nerve.attributes.uv.getY(i)*turn,v=nerve.attributes.uv.getX(i);
  const mod=.97+.075*cos(14*u+3*v)+.04*cos(3*u+10*v);
  col.push(...tint(0xc6ae89,mod+.108*mottle(6*v,12*cos(u),12*sin(u))).toArray());
 }
 nerve.setAttribute("color",new T.Float32BufferAttribute(col,3));
 outside(nerve);add(rear,nerve,m.nerve,"nerve");
 const tip=add(rear,sheet(48,6,(a,t)=>polar(a,.115*(1-.9999*t),0), (a,t)=>tint(t>.28?0xf4d5a8:0xb89773,.92+.06*tone(a,t))),m.nerve,"nerve");
 tip.position.copy(axis.getPoint(1));tip.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),axis.getTangent(1));
}
