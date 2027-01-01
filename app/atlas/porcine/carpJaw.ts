import * as T from "three";

const {cos,sin,PI,abs,exp}=Math;
const {lerp,smoothstep:smooth}=T.MathUtils;
const around=144,section=28,inside=2248;
const count=inside+around*section;
const V=T.Vector3;

// The source has 192 longitudinal intervals. Turn the first 26 rings
// inside the mouth, then flow through the junction with the lips and
// back into the cheek. At station 27 the original surface continues.
// A single closed vertex at the back of the recess avoids a pinhole.
export function muzzle(i:number,x:number,y:number,z:number,revision:1|2=2){
 const k=i===0?0:1+Math.floor((i-1)/108);
 if(k>=27)return [x,y,z] as const;
 const a=i?(i-1)*2*PI/108:0,c=cos(a),s=sin(a);
 const rim=Math.min(k/12,1),q=s*rim;
 const arch=(revision===1?8.84:6.84)*q*q-2.24*c*rim;
 const crease=.137*rim*sin(a*17+.9)*cos(.68*k);
 const flare=Math.max(0,k-12);
 const ramp=smooth(k,16,27);
 const u=-176.25-8.5*(1-(1-rim)**1.52)+arch+.024*flare*flare;
 const b=-11.73-1.54*q*q+(4.97*rim+.52*flare)*c+crease
  -(revision===1?0:0.84*rim*c+0.66*rim*rim*(1-q*q));
 const w=10.58*q+.205*flare*s;
 return [lerp(u,x,ramp),lerp(b,y,ramp),lerp(w,z,ramp)] as const;
}

// Replace the six disconnected illustrative sweeps with one closed
// recurved rim. The pharyngeal floor and its two margins keep their own
// indices and remain on the same individually selectable component.
export function oralRing(g:T.BufferGeometry,revision:1|2=2){
 const {position:p,color:c}=g.attributes;
 if(!g.index||p?.count!==3478||c?.count!==p.count||c.itemSize!==4)return false;
 const pos=new T.BufferAttribute(new Float32Array(count*3),3);
 const color=new T.BufferAttribute(new Float32Array(count*4),4);
 const triangles:number[]=[];
 const old=g.index;
 for(let j=0;j<old.count;j+=3){
  const a=old.getX(j),b=old.getX(j+1),d=old.getX(j+2);
  if(a<inside||b<inside||d<inside){
   if(Math.max(a,b,d)>=inside)return false;
   triangles.push(a,b,d);
  }
 }
 for(let i=0;i<inside;i++){
  const x=p.getX(i);
  const t=1-smooth(x,-184,-153);
  pos.setXYZ(i,x+9.3*t,p.getY(i),p.getZ(i));
  const shade=1-.79*t;
  color.setXYZW(i,c.getX(i)*shade,c.getY(i)*shade,c.getZ(i)*shade,c.getW(i));
 }
 const at=(i:number,j:number)=>inside+(i%around)*section+(j%section);
 for(let i=0;i<around;i++){
  const a=i*2*PI/around,h=cos(a),s=sin(a);
  const outer=1-.19*s*s,nick=exp(-s*s*81);
  const fold=sin(a*42+.72*sin(a*7))+.61*cos(a*27);
  for(let j=0;j<section;j++){
   const b=j*2*PI/section,d=cos(b),v=sin(b);
   const pore=.073*fold*(.78+.22*sin(b*3-a));
   const seam=revision===1?0:h*h;
   const x=-185.48+(revision===1?9.49:7.683)*s*s-2.07*h-d*(2.96*outer+pore-.28*nick)
    +seam*(0.5*h+.12*cos(a*5));
   const y=-11.96+4.82*h-1.43*s*s+h*v*(2.13-.41*h+.23*nick+pore)
    -(revision===1?0:0.84*h+0.66*seam+.19*cos(9*a)*d);
   const z=s*(10.44+(1.64+pore)*v);
   const k=at(i,j),shade=(.81+.14*d+.05*v+.023*fold)*(1-.09*nick);
   pos.setXYZ(k,x,y,z);
   color.setXYZW(k,shade*(1-.12*h),shade*(.89+.041*h),shade*(.87-.34*h),1);
   triangles.push(k,at(i+1,j),at(i+1,j+1),k,at(i+1,j+1),at(i,j+1));
  }
 }
 g.setIndex(triangles);g.setAttribute("position",pos);g.setAttribute("color",color);
 g.deleteAttribute("normal");g.computeVertexNormals();
 return true;
}

export function oralChart(g:T.BufferGeometry){
 if(g.attributes.position?.count!==count)return;
 const atlas=new T.BufferAttribute(new Float32Array(count*4),4);
 for(let i=0;i<around;i++){
  const a=2*PI*i/around;
  for(let j=0;j<section;j++){
   const b=j*2*PI/section;
   // Fraction along the lip and around its roll. Continuous across
   // both symmetries and independent of triangle draw order.
   const u=abs(sin(a));
   const v=.5-cos(a)*(.262+.158*sin(b))-.039*cos(b);
   const coverage=.92-.25*smooth(-cos(b),.12,.98);
   atlas.setXYZW(inside+i*section+j,(420+296*u)/4096,(2688+320*v)/3072,coverage,6);
  }
 }
 return atlas;
}

// Two transport sweeps per side. Their end caps use the adjacent
// ring centre. Longitudinal pigment stays put as the specimen turns.
export function barbelChart(g:T.BufferGeometry){
 if(g.attributes.position?.count!==746||!g.index)return;
 const out=new T.BufferAttribute(new Float32Array(746*4),4);
 for(const side of [0,1])for(const row of [0,1]){
  const base=side*373+row*173,steps=row?21:18;
  for(let i=-1;i<=(steps+1)*9;i++){
   const t=T.MathUtils.clamp(Math.floor(i/9)/steps,0,1);
   const u=(i<0||i===(steps+1)*9)?.5:.5+.5*sin((i%9)*2*PI/9);
   out.setXYZW(base+i+1,(23+600*t)/4096,(1624+128*row+100*u)/3072,
    .953*smooth(t,.025,.28),8);
  }
 }
 return out;
}

// Retain the sealed transport sweeps of the two pairs of barbels.
// The anterior one curls under the upper lip. The longer one anchors
// at the corner. Rebuild the transverse frames rather than shearing
// each ring as we shift the roots into their new seats.
export function seatBarbels(g:T.BufferGeometry,revision:1|2=2){
 const {position:p,color:c}=g.attributes;
 if(!g.index||p?.count!==746||!c||c.count!==p.count)return;
 const out=p.clone(),tint=c.clone();
 for(const side of [-1,1])for(const rear of [false,true]){
  const base=(side===1?373:0)+(rear?173:0),steps=rear?21:18;
  const keys=rear?[[-172.6,-13.4,10.2],[-173.6,-16.8,13.6],[-174.1,-21.6,14.43],[-176.21,-26.14,13.41]]:
                   [[-177.9,-8.62,8.67],[-179.2,-10.52,11.66],[-180.6,-14.13,11.96],[-181.69,-15.4,11.47]];
  if(revision===2){
   // The photographed near barbels curl separately. Retain the far
   // pair in a more folded pose, not a mirror of the near tips.
   if(rear&&side>0)keys.splice(1,3,[-174.2,-17.1,13.3],[-175.6,-22.2,13.15],[-177.5,-27.88,11.7]);
   if(!rear&&side>0)keys.splice(1,3,[-178.59,-10.4,12.4],[-179.71,-13.48,13],[-180.39,-14.1,12.83]);
   if(rear&&side<0)keys.splice(1,3,[-173.4,-17.4,13.74],[-173.41,-19.43,14.03],[-176.12,-21.1,15.46]);
   if(!rear&&side<0)keys.splice(1,3,[-178.6,-10.65,11.62],[-178.3,-13.4,11.46],[-177.6,-14.55,11.77]);
  }
  const path=new T.CatmullRomCurve3(keys.map(([x,y,z])=>new V(x,y,side*z)));
  const temp=new V(),up=new V(0,0,1),right=new V();
  for(let k=-1;k<=steps+1;k++){
   const q=T.MathUtils.clamp(k/steps,0,1);
   const at=path.getPointAt(q),axis=path.getTangentAt(q);
   right.crossVectors(axis,up).normalize();up.crossVectors(right,axis).normalize();
   const size=(rear?1.215:.823)*(1-.931*q**1.35);
   const cap=k<0||k>steps;
   for(let j=0;j<(cap?1:9);j++){
    const index=base+(k<0?0:k>steps?(steps+1)*9+1:1+k*9+j);
    const a=j*2*PI/9;
    temp.copy(at);
    if(cap)temp.addScaledVector(axis,(k<0?-1:1)*size*.45);
    else temp.addScaledVector(up,size*cos(a)).addScaledVector(right,size*sin(a));
    out.setXYZ(index,temp.x,temp.y,temp.z);
    const value=rear?.77-.28*q+.11*cos(a):.347-.195*q+.08*cos(a);
    tint.setXYZ(index,value,value*(rear?.76:.84),value*(rear?.69:1.3));
   }
  }
 }
 g.setAttribute("position",out);g.setAttribute("color",tint);
 g.deleteAttribute("normal");g.computeVertexNormals();
}
