import * as T from "three";

const {sin,cos,PI,abs}=Math;
const {clamp,lerp}=T.MathUtils;
const V=T.Vector3;
type XYZ=[number,number,number];

// Fin margins in the same rest frame as the mounted specimen. The
// two pictures show different membrane poses. These curves describe
// one relaxed, partially folded pose, not measured motion or depth.
export const fins=["fish-tail","fish-dorsal","fish-anal","fish-pectoral","fish-pelvic"];
export const spans=[20,19,8,15,9];
const outlines:XYZ[][]=[
 [[169,29,7],[168,22,7],[165,15,6],[158,8,4],[151,3,3],[149,-3,1],[155,-11,2],[164,-20,5],[167,-28,3],[165,-33,-1],[158,-35,-3],[153,-35,-7],[155,-40,-9],[161,-46,-8],[166,-49,-4]],
 [[-4,62,-12],[5,62,-12],[18,61,-12],[30,60,-11],[44,59,-11],
  [56,55,-10],[68,50,-9],[81,44,-8],[91,37,-7],[95,31,-6]],
 [[65,-46,4],[70,-47,5],[79,-46,3],[87,-42,1],[91,-35,-2],[94,-29,-3]],
 [[-60,-24.5,36],[-57,-27.5,37],[-56,-31.3,38],[-56,-34.4,39],[-58,-37.4,40],[-64,-39.7,40],[-69,-41.4,39],[-76,-42.3,37],[-81,-42.4,34]],
 [[-19,-49.2,13.3],[-13,-50.6,13.8],[-5,-50.5,14.2],[3,-49,14.8],[9,-47.2,15.1],[12,-45,15.3]]
];
const edge=outlines.map(points=>new T.CatmullRomCurve3(points.map(q=>new V(...q)),false,"centripetal"));

// The first two grids are the two sides of the web, followed by one
// closed sweep per principal ray and a pair of branches on inner rays.
export const webCount=(n:number)=>22*(1+5*n);
export const fanCount=(n:number)=>webCount(n)+72*(n+1)+54*(n-1);
export function rayStation(n:number,i:number,v:number){
 const d=i-webCount(n),j=d<72?0:1+Math.floor((d-72)/126);
 const part=(d-72)%126;
 const split=j>0&&j<n&&part>=72;
 return (j+(split?(part<99?-1:1)*.27*clamp((v-.57)/.43,0,1):0))/n;
}

type Point=(u:number,v:number)=>T.Vector3;
type Attribute=T.BufferAttribute|T.InterleavedBufferAttribute;
function fan(f:number,n:number,p:Attribute,offset:number,side:number):Point{
 const stride=11*(1+5*n);
 const roots=Array.from({length:5*n+1},(_,i)=>{
  const k=offset+i*11;
  const centre=new V().fromBufferAttribute(p,k).lerp(new V().fromBufferAttribute(p,k+stride),.5);
  if(f===3){
   // Embed the base under the rear lip of the gill cover.
   const u=i/(5*n);
   centre.set(-107.7-1.1*u,-25.1-6.1*u,side*(22.71-2.67*u));
  }
  return centre;
 });
 return (u,v)=>{
  const a=u*5*n,i=Math.min(Math.floor(a),5*n-1);
  const root=roots[i].clone().lerp(roots[i+1],a-i);
  const tip=edge[f].getPoint(u);
  tip.z*=side;
  if(side<0){
   tip.x+=1.18*sin(u*2.45);
   tip.z-=1.13-.73*u;
   tip.y+=f===3?2.78:-1.09;
  }
  const fan=sin(PI*v),notch=(1-cos(PI*2*u*n))*.0047*v**7;
  const point=root.lerp(tip,v-notch);
  const flute=0.033*cos(2*PI*u*n)*sin(PI*v*.94);
  if(f===0){
   point.x+=fan*(.74-1.32*u);
   point.y+=fan*(1.61-3.48*u);
   point.z+=fan*(3.24*sin(u*PI*2-.69)+1.16*cos(12.4*u))+flute;
  }else if(f===1){
   point.y+=fan*(1.49-.56*u);
   point.z+=fan*(-.67+.42*cos(6.27*u))+flute;
  }else if(f===2){
   point.y+=.84*fan;
   point.z+=(1.77*sin(4.86*u)+1.14)*fan+flute;
  }else{
   point.x+=fan*(.65-1.67*u);
   point.y+=fan*(.73-1.94*u);
   point.z+=side*((f===3?2.23:.91)*fan+fan*(f===3?1.13:.66)*cos(u*PI)+flute);
  }
  return point;
 };
}

// A rotation-minimising frame keeps the round cross-section of a ray
// through a crease. Keep both short end caps and the original indices.
function support(out:T.BufferAttribute,offset:number,n:number,start:number,point:Point,branch:boolean,margin:boolean){
 const steps=branch?4:9,sides=branch?5:7;
 const path=Array.from({length:steps+1},(_,i)=>{
  const v=branch?.57+.43*i/steps:i/steps;
  return point(rayStation(n,start,v),v);
 });
 const axis=new V(),bitangent=new V(),normal=new V(),v=new V();
 for(let k=0;k<=steps;k++){
  axis.subVectors(path[Math.min(k+1,steps)],path[Math.max(0,k-1)]).normalize();
  if(!k)normal.set(0,abs(axis.z)>.92?1:0,abs(axis.z)>.92?0:1);
  bitangent.crossVectors(axis,normal).normalize();normal.crossVectors(bitangent,axis);
  const radius=branch?lerp(.264,.106,k/steps):lerp(margin?.764:.563,margin?.237:.161,k/steps);
  const at=offset+start+1+k*sides;
  for(let j=0;j<sides;j++){
   const a=j*2*PI/sides;
   v.copy(path[k]).addScaledVector(normal,radius*cos(a)).addScaledVector(bitangent,radius*sin(a));
   out.setXYZ(at+j,v.x,v.y,v.z);
  }
  if(k===0||k===steps){
   v.copy(path[k]).addScaledVector(axis,(k?1:-1)*radius*.45);
   out.setXYZ(k?at+sides:at-1,v.x,v.y,v.z);
  }
 }
}

export function shapeFin(id:string,g:T.BufferGeometry){
 const f=fins.indexOf(id),p=g.attributes.position;
 if(f<0||!(p instanceof T.BufferAttribute)||!g.index)return;
 const n=spans[f],per=fanCount(n),paired=f>=3,half=webCount(n)/2;
 if(p.count!==per*(paired?2:1)||g.attributes.atlasWild?.count!==p.count)return;
 const out=p.clone();
 for(let k=0;k<p.count;k+=per){
  const point=fan(f,n,p,k,paired&&k===0?-1:1);
  const side=f===2||f===4?-1:1;
  for(let j=0;j<half;j++){
   const u=Math.floor(j/11)/(5*n),v=(j%11)/10;
   const centre=point(u,v);
   const du=point(Math.min(1,u+.38/n),v).sub(point(Math.max(0,u-.38/n),v));
   const dv=point(u,Math.min(1,v+.001)).sub(point(u,Math.max(0,v-.001)));
   const thickness=(f===3?0.437:.413)*(1-.687*v)+.043*cos(2*PI*u*n);
   const w=du.cross(dv).normalize().multiplyScalar(thickness*side);
   out.setXYZ(k+j,centre.x+w.x,centre.y+w.y,centre.z+w.z);
   out.setXYZ(k+j+half,centre.x-w.x,centre.y-w.y,centre.z-w.z);
  }
  let at=2*half;
  for(let j=0;j<=n;j++){
   const margin=j===0||j===n;
   support(out,k,n,at,point,false,margin);
   at+=72;
   if(!margin)for(let i=0;i<2;i++){
    support(out,k,n,at,point,true,false);
    at+=27;
   }
  }
 }
 g.setAttribute("position",out);g.deleteAttribute("normal");g.computeVertexNormals();
 g.computeBoundingBox();g.computeBoundingSphere();
}
