import * as T from "three";

type Part={id?:string;geometry:T.BufferGeometry};
type Point=[number,number,number];
const {sin,cos,PI,exp}=Math;
const {smoothstep:smooth,lerp}=T.MathUtils;
const V=T.Vector3;
const rim=2248,around=144,section=28;
const vertex=(ring:number,slot:number)=>1+(ring-1)*108+(slot+108)%108;

// Verify the mounted v2 geometry and topology before replacing any attribute.
// Restrict this derivation to the v3 registration step, before cluster capture.
function matches(g:T.BufferGeometry,count:number,faces:number,key:number){
 const p=g.attributes.position,I=g.index;
 if(!(p instanceof T.BufferAttribute)||p.count!==count||p.itemSize!==3||
   !(g.attributes.normal instanceof T.BufferAttribute)||g.attributes.normal.count!==count||
   !I||I.count!==faces*3||g.drawRange.start!==0||g.drawRange.count<I.count)return false;
 let h=0x811c9dc5;
 for(let i=0;i<p.count;i++){
  h=Math.imul(h^Math.round(p.getX(i)*1000),16777619);
  h=Math.imul(h^Math.round(p.getY(i)*1000),16777619);
  h=Math.imul(h^Math.round(p.getZ(i)*1000),16777619);
 }
 for(let i=0;i<I.count;i++)h=Math.imul(h^I.getX(i),16777619);
 return (h>>>0)===key;
}

// One seat shared by the cavity wall and the separately removable lip.
// The corner trails the premaxilla. The lower roll is fuller and set back.
function seat(a:number):Point{
 const h=cos(a),s=sin(a);
 return [-189.91+8.81*s*s-1.57*h,-22.83+6.23*h+2.94*h*h,10.66*s];
}
function lips(p:T.BufferAttribute){
 for(let i=0;i<around;i++){
  const a=i*2*PI/around,h=cos(a),s=sin(a),[x,y,z]=seat(a);
  const centre=exp(-s*s*62),ridge=sin(42*a+.66*sin(7*a))+.46*cos(27*a);
  for(let j=0;j<section;j++){
   const b=j*2*PI/section,d=cos(b),v=sin(b);
   const crease=.058*ridge*(.76+.24*sin(3*b-a));
   const lip=2.77+.20*h-.91*s*s-.26*centre+crease;
   const roll=2.94-.78*h-.23*s*s+.09*centre+crease;
   p.setXYZ(rim+i*section+j,x-d*lip-.36*h*v,
    y+h*v*roll-.31*d*h+.12*cos(9*a)*d,z+s*v*(1.59+crease));
  }
 }
}

// Preserve the posterior seam. Only rings in the original muzzle change.
// The pole closes the recess. The roll exits into a short convex cushion
// before the shallow break in the bridge and the untouched nasal tubes.
function snout(p:T.BufferAttribute){
 const pole:Point=[-179.44,-19.64,0];
 const lower=Array.from({length:35},(_,k)=>k?p.getY(vertex(k,54)):0);
 p.setXYZ(0,...pole);
 for(let i=0;i<108;i++){
  const a=i*2*PI/108,h=cos(a),s=sin(a),[x,y,z]=seat(a);
  const old=vertex(12,i),dx=x-p.getX(old),dy=y-p.getY(old),dz=z-p.getZ(old);
  for(let k=1;k<=12;k++){
   const q=k/12;
   p.setXYZ(vertex(k,i),lerp(pole[0],x,q*q*(3-2*q)),lerp(pole[1],y,q),z*q);
  }
  for(let k=13;k<35;k++){
   const j=vertex(k,i),r=1-smooth(k,12,23);
   const bridge=smooth(h,.46,.96),tip=smooth(k,13,18)*(1-smooth(k,19,23));
   const dip=smooth(k,20,23)*(1-smooth(k,23,28));
   const jaw=smooth(-h,.045,.53)*smooth(k,13,18)*(1-smooth(k,27,35));
   const chin=lower[k]+.49+.85*s*s;
   p.setXYZ(j,p.getX(j)+dx*r+bridge*(-3.21*tip+1.08*dip),
    lerp(p.getY(j)+dy*r,chin,.91*jaw)-bridge*(.24*tip+.22*dip),
    p.getZ(j)+dz*r+1.07*s*jaw);
  }
 }
}

// Root coordinates are actual vertices on the newly fitted cheek.
// Parallel transport keeps all four closed sweeps circular at bends.
function roots(p:T.BufferAttribute,head:T.BufferAttribute,folded:boolean){
 const up=new V(),right=new V(),v=new V();
 for(const side of [-1,1])for(const rear of [false,true]){
  const base=(side>0?373:0)+(rear?173:0),steps=rear?21:18;
  const root=new V().fromBufferAttribute(head,vertex(rear?26:23,side*(rear?31:26)));
  const keys:Point[]=rear?
   (side>0?folded?[[-176.95,-23.28,16.35],[-177.41,-26.57,16.37],[-179.63,-30.62,14.9],[-180.63,-34.97,11.8]]:
     [[-177.97,-24.11,16.7],[-178.84,-29.56,15.81],[-179.52,-34,13.4],[-180.05,-36.55,10.05]]:
    [[-178.5,-24.4,16.25],[-182.9,-25.6,15.36],[-186.7,-25.85,14.74],[-188.4,-27.12,13.96]]):
   (side>0?folded?[[-179.37,-15.65,14.0],[-179.57,-17.62,14.69],[-180.15,-19.19,15.3]]:
     [[-180.86,-15.28,14.2],[-180.68,-17.04,14.96],[-180.70,-19.56,15.41]]:
    [[-180.3,-15.73,14.1],[-180,-18.75,14.9],[-179.54,-20.27,14.1]]);
  root.z-=side*(rear?1.21:.83);
  const path=new T.CatmullRomCurve3([root,...keys.map(([x,y,z])=>new V(x,y,side*z))]);
  up.set(0,0,1);
  for(let k=0;k<=steps;k++){
   const q=k/steps,at=path.getPointAt(q),axis=path.getTangentAt(q);
   right.crossVectors(axis,up).normalize();up.crossVectors(right,axis).normalize();
   const radius=(rear?1.25:.824)*(1-.914*q**1.65)*(1+.12*(1-smooth(q,0,.23)));
   for(let j=0;j<9;j++){
    const a=j*2*PI/9;
    v.copy(at).addScaledVector(up,radius*cos(a)).addScaledVector(right,radius*sin(a));
    p.setXYZ(base+1+k*9+j,v.x,v.y,v.z);
   }
   if(k===0||k===steps){
    v.copy(at).addScaledVector(axis,(k===0?-.45:.53)*radius);
    p.setXYZ(base+(k===0?0:1+(steps+1)*9),v.x,v.y,v.z);
   }
  }
 }
}
function install(g:T.BufferGeometry,p:T.BufferAttribute,from:number,to:number){
 const n=g.attributes.normal as T.BufferAttribute;
 g.setAttribute("position",p);g.deleteAttribute("normal");g.computeVertexNormals();
 const fresh=g.attributes.normal;
 if(from>0||to<p.count){
  const saved=n.clone();
  for(let i=from;i<to;i++)saved.setXYZ(i,fresh.getX(i),fresh.getY(i),fresh.getZ(i));
  g.setAttribute("normal",saved);
 }
 g.computeBoundingBox();g.computeBoundingSphere();
}
export function carpMuzzle(surfaces:readonly Part[],folded:boolean){
 const get=(id:string)=>surfaces.find(s=>s.id===id)?.geometry;
 const body=get("fish-body"),mouth=get("fish-mouth"),barbels=get("fish-barbels");
 if(!body||!mouth||!barbels||!matches(body,37683,73586,1808408241)||
    !matches(mouth,6280,12548,1518240012)||!matches(barbels,746,1476,2006602919))return false;
 const copy=(g:T.BufferGeometry)=>(g.attributes.position as T.BufferAttribute).clone();
 const skin=copy(body),lip=copy(mouth),whiskers=copy(barbels);
 snout(skin);lips(lip);roots(whiskers,skin,folded);
 install(body,skin,0,1+35*108);install(mouth,lip,rim,lip.count);install(barbels,whiskers,0,whiskers.count);
 return true;
}
