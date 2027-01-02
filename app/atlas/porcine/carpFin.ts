import * as T from "three";

const {sin,cos,PI,abs}=Math;
const {clamp,lerp}=T.MathUtils;
const V=T.Vector3;
type XYZ=[number,number,number];

// Fin margins in the same rest frame as the mounted specimen. The
// two pictures show different membrane poses. These curves estimate
// resting shapes, not measured motion or depth.
export const fins=["fish-tail","fish-dorsal","fish-anal","fish-pectoral","fish-pelvic"];
export const spans=[20,19,8,15,9];
// Keep the original mounting curves for the saved section planes
// of the first photo edition. Both editions share the mesh indices.
const original:XYZ[][]=[
 [[169,29,7],[168,22,7],[165,15,6],[158,8,4],[151,3,3],[149,-3,1],[155,-11,2],[164,-20,5],[167,-28,3],[165,-33,-1],[158,-35,-3],[153,-35,-7],[155,-40,-9],[161,-46,-8],[166,-49,-4]],
 [[-4,62,-12],[5,62,-12],[18,61,-12],[30,60,-11],[44,59,-11],
  [56,55,-10],[68,50,-9],[81,44,-8],[91,37,-7],[95,31,-6]],
 [[65,-46,4],[70,-47,5],[79,-46,3],[87,-42,1],[91,-35,-2],[94,-29,-3]],
 [[-60,-24.5,36],[-57,-27.5,37],[-56,-31.3,38],[-56,-34.4,39],[-58,-37.4,40],[-64,-39.7,40],[-69,-41.4,39],[-76,-42.3,37],[-81,-42.4,34]],
 [[-19,-49.2,13.3],[-13,-50.6,13.8],[-5,-50.5,14.2],[3,-49,14.8],[9,-47.2,15.1],[12,-45,15.3]]
];
const outlines:XYZ[][]=[
 [[170.3,32.24,6.59],[170.57,24.57,6.15],[168.34,13.78,5.7],[161.2,4.44,3.76],[154.76,-1.12,2.81],[150.81,-6.17,1.86],[155.66,-14.42,3.41],[164,-25.57,4.96],[164.36,-33.95,4],[161.87,-36.26,1.05],[155.79,-35.59,-3.91],[150.71,-35.93,-8.86],[148.63,-40.26,-10.82],[154.54,-46.59,-9.78],[161.45,-52.91,-6.74],[164.35,-55.23,-1.7],[159.24,-55.55,1.34]],
 [[-18.78,65.94,-4.44],[-10.9,67.1,-1.33],[-5.02,67.2,-0.24],[-0.14,64.97,-1.15],[6.75,61.62,-1.08],[16.64,60.56,-1.03],[30.53,59.47,-0.98],[49.43,56.36,-0.95],[65.32,51.83,-1.93],[81.22,47.08,-2.92],[90.13,41.41,-2.92],[94.04,35.72,-2.94],[96.95,29.51,-1.97]],
 [[65.85,-41,3.2],[74.83,-43.97,3.75],[84.82,-45.14,3.92],[90.02,-44.21,4.39],[91.33,-38.36,4.18],[92.05,-31.01,3.08],[92.98,-26.35,2.09]],
 [[-58.52,-24.2,27.22],[-54.46,-30.23,27.45],[-54.11,-37.05,24.91],[-55.33,-41.15,22],[-57.76,-43.85,19.52],[-61.1,-45.64,17.48],[-63.35,-46.51,16.86],[-66.52,-46.88,15.78],[-69.59,-46.93,14.73]],
 [[-26,-46.62,13.88],[-16.38,-48.21,16.89],[-5.83,-48.23,17.45],[4.63,-47.79,18.97],[11.01,-46.27,18.33],[14.32,-44.28,17.05]]
];
const curves=(shape:XYZ[][])=>shape.map(points=>new T.CatmullRomCurve3(points.map(q=>new V(...q)),false,"centripetal"));

const edge=curves(outlines),prior=curves(original);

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

// The second preparation shows the paired pelvic fins close to the
// abdomen. Estimate the margin, root occlusion and unequal sweep in
// three dimensions. No view-dependent deformation.
const [tuckedTip]=curves([
 [[-24.23,-44.61,16.17],[-15.81,-46.99,19.37],[-5.35,-46.64,21.63],
  [6.84,-46.5,21.32],[11.42,-45.45,21.28],[10.84,-40.82,20.42]]
]);
function ventral(side:number):Point{
 return (u,v)=>{
  const a=new V(-40.64+15.29*u,-40.32+7.32*u,13.33+5.61*u);
  const b=tuckedTip.getPoint(u);
  const rib=cos(PI*18*u),bend=sin(PI*v);
  if(side<0){
   b.x+=-9+1.1*u;
   b.z+=.81*(1-u);
   b.y+=-3.98-2.28*u;
  }
  const p=a.lerp(b,v-(1-rib)*.0037*v**7);
  p.x+=bend*(.43-1.26*u);
  p.y+=bend*(side<0 ? .26+3.25*u : 1.06+2.12*u+.79*u*(1-v));
  p.z=side*(p.z+bend*(2.92+1.27*u)+.033*rib*sin(PI*v*.94));
  return p;
 };
}

function fan(f:number,n:number,p:Attribute,offset:number,side:number,legacy:boolean):Point{
 const stride=11*(1+5*n);
 const roots=Array.from({length:5*n+1},(_,i)=>{
  const k=offset+i*11;
  const centre=new V().fromBufferAttribute(p,k).lerp(new V().fromBufferAttribute(p,k+stride),.5);
  if(f===3){
   // Embed the base under the rear lip of the gill cover.
   const u=i/(5*n);
   centre.set(-107.7-1.1*u,-25.1-(legacy?6.1:5.9)*u,side*(legacy?22.71-2.67*u:25.1-1.61*u));
  }
  return centre;
 });
 return (u,v)=>{
  const a=u*5*n,i=Math.min(Math.floor(a),5*n-1);
  const root=roots[i].clone().lerp(roots[i+1],a-i);
  const tip=(legacy?prior:edge)[f].getPoint(u);
  tip.z*=side;
  if(side<0){
   tip.x+=1.18*sin(u*2.45);
   tip.z-=!legacy&&f===3?1.13+1.5*u:1.13-.73*u;
   tip.y+=f===3?2.78:-1.09;
  }
  const fan=sin(PI*v),notch=(1-cos(PI*2*u*n))*.0047*v**7;
  const point=root.lerp(tip,v-notch);
  const flute=0.033*cos(2*PI*u*n)*sin(PI*v*.94);
  if(f===0){
   point.x+=fan*(.74-1.32*u);
   point.y+=fan*(legacy?1.61-3.48*u:-5.98+10.41*u-5.14*u*u-1.1*v);
   const sweep=sin(u*PI*2-.69),wave=cos(12.4*u);
   point.z+=fan*(legacy?3.24*sweep+1.16*wave:1.87*sweep+.69*wave)+flute;
  }else if(f===1){
   point.y+=fan*(legacy?1.49-.56*u:.5-1.37*u);
   point.z+=fan*(-.67+.42*cos(6.27*u))+flute;
  }else if(f===2){
   point.y+=.84*fan;
   point.z+=(1.77*sin(4.86*u)+1.14)*fan+flute;
  }else{
   if(f===3&&!legacy){
    // A shallow, cupped fan over the ventrolateral part of the body.
    // The outer margin folds back inwards beneath the free edge.
    point.x+=fan*(1.63-2.1*u)+.092*sin(26.6*u)*v**4;
    point.y+=fan*(1.8-2.1*u)+.056*flute;
    const arch=1.72+2.11*u;
    point.z+=side*(fan*arch+flute);
    return point;
   }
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

export function shapeFin(id:string,g:T.BufferGeometry,revision:1|2=2,folded?:boolean){
 const legacy=revision===1;
 const f=fins.indexOf(id),p=g.attributes.position;
 if(f<0||!(p instanceof T.BufferAttribute)||!g.index)return;
 const n=spans[f],per=fanCount(n),paired=f>=3,half=webCount(n)/2;
 if(p.count!==per*(paired?2:1)||g.attributes.atlasWild?.count!==p.count)return;
 const out=p.clone();
 for(let k=0;k<p.count;k+=per){
  const lower=paired&&k===0?-1:1;
  const point=f===4&&folded?ventral(lower):fan(f,n,p,k,lower,legacy);
  const side=f===2||f===4?-1:1;
  for(let j=0;j<half;j++){
   const u=Math.floor(j/11)/(5*n),v=(j%11)/10;
   const centre=point(u,v);
   const du=point(Math.min(1,u+.38/n),v).sub(point(Math.max(0,u-.38/n),v));
   const dv=point(u,Math.min(1,v+.001)).sub(point(u,Math.max(0,v-.001)));
   const thickness=(f===3?(legacy?.437:.316):.413)*(1-.687*v)+.043*cos(2*PI*u*n);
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
 // A closed membrane shares boundary vertices with a narrow rim. The
 // area-weighted rim normals can otherwise point below the membrane at
 // the turn of a fold. Blend the front and back separately using their
 // common thickness vector. Support cylinders keep their own normals.
 const normal=g.attributes.normal;
 const polar=new V(),v=new V();
 for(let k=0;k<p.count;k+=per)for(let j=k;j<k+half;j++){
  polar.fromBufferAttribute(out,j).sub(v.fromBufferAttribute(out,j+half)).normalize();
  for(const at of [j,j+half]){
   v.fromBufferAttribute(normal,at);
   const side=at===j?1:-1;
   if(v.dot(polar)*side>.93)continue;
   v.addScaledVector(polar,(1.6-v.dot(polar)*side)*side).normalize();
   normal.setXYZ(at,v.x,v.y,v.z);
  }
 }
 if(!legacy){
  // Weight both halves of the edge equally. Averaging a broad web
  // triangle with a nearly edge-on rim can invert its highlight.
  const order=g.index.array;
  const rims=new Map<number,T.Vector3>();
  const q=new V(),r=new V(),s=new V();
  for(let i=0;i<order.length;i+=3){
   const a=order[i],b=order[i+1],c=order[i+2];
   const lo=Math.min(a,b,c)%per,hi=Math.max(a,b,c)%per;
   if(lo>=half||hi<half||hi>=2*half)continue;
   q.fromBufferAttribute(out,a);
   r.fromBufferAttribute(out,b).sub(q);
   s.fromBufferAttribute(out,c).sub(q);
   r.cross(s).normalize();
   for(const j of [a,b,c]){
    if(!rims.has(j))rims.set(j,new V());
    rims.get(j)!.add(r);
   }
  }
  for(const [j,tangent] of rims){
   const pair=j%per<half?j+half:j-half;
   polar.fromBufferAttribute(out,j).sub(v.fromBufferAttribute(out,pair)).normalize();
   tangent.addScaledVector(polar,-tangent.dot(polar)).normalize();
   v.copy(polar).addScaledVector(tangent,.59).normalize();
   normal.setXYZ(j,v.x,v.y,v.z);
  }
 }
 g.computeBoundingBox();g.computeBoundingSphere();
}
