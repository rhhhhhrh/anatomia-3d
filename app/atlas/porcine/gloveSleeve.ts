import * as T from "three";
import type {HandSide} from "./gloveGeometry";

const V=T.Vector3,s=Math.sin,tau=2*Math.PI;
const smooth=(x:number)=>x<=0?0:x>=1?1:x*x*(3-2*x);
const edge=[
 [-1.6,-1.8,.68],[-.78,.37,.79],[.06,1.52,.94],[.9,1.98,1],[1.8,1.89,.98],[2.7,1.45,.9],
 [3.85,1.28,.88],[7.6,1.6,.96],[10.85,1.72,.94],[13.85,1.76,.79],[18,.74,.6]
];
const gown=[
 [11.4,32.1,.59],[12.55,33.9,.69],[13.65,35.44,.86],[15.15,36.6,.98],[17,37.2,1],
 [19,37.42,.96],[21,37.55,.94],[23.4,38.15,.96],[26,39.33,.99],[29,40.33,1],[32,40.66,.99],
 [36,40.4,.95],[40,40.02,.91],[44,40.15,.9],[49,41.28,.94],[56,43.68,.99],[66,46.35,1],
 [79,46.98,.98],[93,45.96,.94],[107,47.64,.99],[132,51,1],[165,54,1],[215,57,1],[278,60,1]
];

// The same scaled wrist segments used by gloveGeometry. Intersect the ray
// from the original sleeve axis with each segment's elliptic tube. Extend
// the tube over the rounded end, where the rubber is hidden by the gather.
function wristSection(left:boolean,ring:boolean){
 const root=left?new V(-10,-97,-30):new V(37,ring?-116:-117,11);
 const tip=left?new V(-4,-35,-18):ring?new V(32,-67,28):new V(31,-67,23);
 const axes=left?new V(1.10,1,.81):ring?new V(1.16,1,.8):new V(1.13,1,.79);
 const e=tip.sub(root).divide(axes),inv=1/e.lengthSq(),p=new V(),v=new V();
 const r0=left||ring?29:28.6,dr=ring?2:1;
 return (centre:T.Vector3,ray:T.Vector3)=>{
  p.subVectors(centre,root).divide(axes);v.copy(ray).divide(axes);
  const t=p.dot(e)*inv,f=v.dot(e)*inv;
  p.addScaledVector(e,-t);v.addScaledVector(e,-f);
  const r=r0+t*dr,k=f*dr;
  const A=v.lengthSq()-k*k,B=p.dot(v)-r*k,C=p.lengthSq()-r*r;
  return (Math.sqrt(B*B-A*C)-B)/A;
 };
}

// Tangent-space thread relief only. Rest UVs follow the folds, with a
// mipmapped repeat for distant wrists. Compact uses vertex shading alone.
function weave(cloth:boolean){
 const n=64,h=new Float32Array(n*n),data=new Uint8Array(n*n*4);
 let seed=cloth?1967:6173;
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const u=x*tau/n,v=y*tau/n;
  seed=(Math.imul(1664525,seed)+1013904223)>>>0;
  const noise=seed/4294967296-.5;
  h[y*n+x]=cloth?.07*noise+.034*s(13*u+v)*s(16*v-u)+.018*s(7*u+5*v+.5*s(3*v))
   :.038*noise+.115*s(6*u+.21*s(3*v))+.043*s(12*u)*s(13*v);
 }
 const get=(x:number,y:number)=>h[((y+n)%n)*n+(x+n)%n];
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const dx=get(x-1,y)-get(x+1,y),dy=get(x,y-1)-get(x,y+1),k=4*(y*n+x);
  const z=127/Math.sqrt(1+dx*dx+dy*dy);
  data[k]=Math.round(128+dx*z);data[k+1]=Math.round(128+dy*z);
  data[k+2]=Math.round(128+z);data[k+3]=255;
 }
 const map=new T.DataTexture(data,n,n,T.RGBAFormat);
 map.wrapS=map.wrapT=T.RepeatWrapping;
 map.generateMipmaps=true;map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
 map.needsUpdate=true;
 return map;
}

// Short compression folds curve around the elastic and taper before
// meeting the free sleeve. The second pair sits off the first pair's axis.
function gather(u:number,d:number){
 if(d<=14||d>=82)return 0;
 const bump=(x:number)=>{const t=1-.25*x*x;return t>0?t*t*t:0};
 const first=d-22.7+2.64*s(2*u+.57)+1.23*s(3*u+1.14);
 const second=d-39.4+8.6*s(2*u-.46)+4.2*s(u+.41);
 const front=.77+.22*s(u+.58),rear=.68+.29*s(3*u-.19);
 return smooth((d-14)/5.6)*(
  front*(.86*bump((first+3.7)/2.65)-1.68*bump(first/2.42)+.74*bump((first-4.6)/3.5))
  +rear*(1.75*bump((second+7.8)/5.42)-3.2*bump(second/4.66)+.95*bump((second-9.3)/6.23))
  +.74*s(6*u+.12*d+.48*s(2*u))*bump((d-25)/11)
 );
}

export function gloveSleeve(side:HandSide,compact:boolean,ring=false){
 const group=new T.Group(),left=side==="left";
 const start=left?new V(-9,-81,-27):new V(37,-101,14);
 const axis=(left?new V(-.25,-1,-.21):new V(.18,-1,-.29)).normalize();
 const a=new V().crossVectors(axis,new V(0,0,1)).normalize(),b=new V().crossVectors(a,axis);
 const wrist=wristSection(left,ring&&!left),phase=left?.68:-.45;
 const n=compact?48:72,stride=n+1,centre=new V(),ray=new V(),p=new V();
 function layer(rows:number[][],cloth:boolean){
  const xyz:number[]=[],shades:number[]=[],tri:number[]=[],uv:number[]=[];
  for(let j=0;j<rows.length;j++)for(let i=0;i<=n;i++){
   const [d,r,occlusion]=rows[j],angle=tau*(i%n)/n,u=angle+phase;
   const loose=cloth?smooth((d-14)/24):0;
   const roll=.49*s(2*u+.48)+.22*s(3*u-.72)+.11*s(5*u);
   const drift=smooth((d-13)/39)*(3.55*s(2*u-.45)+1.87*s(3*u+.51)+1.33*s(u+.34));
   const y=d+roll+drift;
   centre.copy(start).addScaledVector(axis,y);
   ray.copy(a).multiplyScalar(Math.cos(angle)).addScaledVector(b,.8*s(angle));
   // Same wandering seam on both layers. The hidden edge enters the
   // glove only once. Drape the loose fabric off the fitted wrist.
   const base=loose===1?33:wrist(centre,ray);
   const arc=.066*Math.min(74,d)+.012*Math.max(0,d-74);
   const fold=.72*s(4*u-.51*arc+.33*s(2*u+arc))+.51*s(6*u+.42*arc+.62*s(u-.37*arc))
    +.24*s(9*u+.27*arc-.36*s(2*u))+.16*s(3*u-arc+.7);
   const amp=cloth?.17+2.44*smooth((d-13)/17):.13+.13*smooth((d-3)/9);
   const wrinkle=cloth?gather(u,d):0;
   const width=cloth?r+(base-33)*(1-loose):base+r;
   p.copy(centre).addScaledVector(ray,width+amp*fold+wrinkle);
   xyz.push(p.x,p.y,p.z);
   const lum=occlusion*(1+(.014+.04*loose)*fold+.044*wrinkle);
   shades.push(lum,lum,lum);
   if(!compact)uv.push((cloth?20:25)*i/n,d/(cloth?10:8));
   if(j>0&&i<n){
    const k=(j-1)*stride+i;
    tri.push(k,k+stride,k+1,k+1,k+stride,k+stride+1);
   }
  }
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(xyz,3));
  g.setAttribute("color",new T.Float32BufferAttribute(shades,3));
  if(!compact)g.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  g.setIndex(tri);g.computeVertexNormals();
  const normal=g.attributes.normal;
  for(let k=0;k<normal.count;k+=stride){
   p.fromBufferAttribute(normal,k).add(ray.fromBufferAttribute(normal,k+n)).normalize();
   normal.setXYZ(k,p.x,p.y,p.z);normal.setXYZ(k+n,p.x,p.y,p.z);
  }
  const map=compact?null:weave(cloth);
  const m=new T.MeshStandardMaterial({color:cloth?0x325966:0x375e78,vertexColors:true,normalMap:map,
   metalness:0,roughness:cloth?.92:.81,side:T.DoubleSide});
  if(map)m.addEventListener("dispose",()=>map.dispose());
  const obj=new T.Mesh(g,m);obj.castShadow=obj.receiveShadow=true;group.add(obj);
 }
 layer(edge,false);layer(gown,true);
 return group;
}
