import * as T from "three";
import {fins,spans,fanCount,webCount,rayStation} from "./carpFin";

const n=15, count=fanCount(n), half=webCount(n)/2;
const issued=new WeakMap<T.BufferGeometry,number>();
const V=T.Vector3;
const {sin,cos,PI}=Math;
const {lerp}=T.MathUtils;
type XYZ=[number,number,number];
const curve=(p:XYZ[])=>new T.CatmullRomCurve3(p.map(q=>new V(...q)),false,"centripetal");
// Distal landmarks in the rest frame, ordered by principal ray.
// Both fixed poses share the two root lines and the same vertex indexing.
const folded=curve([
 [-61.32,-19.8,30.54],[-58.78,-20.76,30.24],[-56.6,-22.99,29.6],[-55.83,-25.16,29],
 [-55.65,-27.3,28.3],[-55.29,-29.42,27.5],[-55.43,-32.14,26.5],[-56.04,-35.04,25.3],
 [-57.04,-37.66,24],[-57.56,-40.15,22.8],[-58.47,-42.58,21.4],[-59.64,-44.17,20.2],
 [-61.53,-45.29,19],[-64,-45.92,17.8],[-67.02,-46.19,16.6],[-70.67,-46.3,15.4]
]);
const resting=curve([
 [-60.93,-39.83,26],[-59.63,-41.34,29],[-57.62,-42.24,32],[-56.66,-42.51,35],
 [-56.96,-42.85,38],[-57.69,-43.35,41],[-58.65,-43.82,44],[-60.42,-44.41,47],
 [-62.72,-45.15,50],[-64.46,-45.97,52.5],[-66.25,-46.93,54.4],[-69.06,-47.18,55.8],
 [-72.95,-47.07,56.7],[-78.11,-46.97,57.1],[-83.28,-46.58,57.3],[-88.21,-45.7,57.3]
]);

// Quadratic transverse offsets at the eleven longitudinal stations.
// Each triple is the upper, middle control and lower offset in model Y.
// All points are specimen-space controls, including between stations.
const camber=new T.CatmullRomCurve3(([
 [0,0,0],
 [-2.23,-1.2,-0.24],
 [-2.03,-1.01,0.29],
 [-3.24,-0.83,0.87],
 [-2.97,-0.52,1.51],
 [-2.18,-0.17,1.77],
 [-1.42,0.16,1.66],
 [-1.13,0.25,1.41],
 [-0.73,-0.28,0.93],
 [-0.18,-0.3,0.53],
 [-0.98,0,0]
] as XYZ[]).map(q=>new V(...q)),false,"catmullrom");

function signature(g:T.BufferGeometry){
 const {position:p,normal}=g.attributes,idx=g.index;
 if(!(p instanceof T.BufferAttribute)||!(p.array instanceof Float32Array)||p.itemSize!==3||
    p.normalized||p.count!==2*count||!(normal instanceof T.BufferAttribute)||normal.itemSize!==3||
    !(normal.array instanceof Float32Array)||normal.count!==p.count||!idx||idx.count!==41880||
    idx.normalized||idx.itemSize!==1||g.drawRange.start!==0||!(g.drawRange.count>=idx.count)||
    g.attributes.atlasWild?.count!==p.count||g.attributes.color?.count!==p.count)return;
 const bits=new Uint32Array(p.array.buffer,p.array.byteOffset,p.array.length);
 let h=0x811c9dc5;
 for(let i=0;i<bits.length;i++)h=Math.imul(h^bits[i],16777619);
 for(let i=0;i<idx.count;i++)h=Math.imul(h^idx.getX(i),16777619);
 return h>>>0;
}

function surface(side:number,pose:number){
 const t=side>0?pose:0;
 return (u:number,v:number)=>{
  const sweep=.4-(1-.8*u)*sin(PI*u);
  const root=new V(-108.6-.57*u+sweep,-24.38-4.42*u,side*((side>0?24.97-1.38*u:25.82-1.8*u)+.12*sweep));
  const a=folded.getPoint(u);
  if(side<0){
   a.x+=.72*sin(2.45*u);a.y+=1.81;a.z=-a.z-1.95-.6*u;
  }else if(t>0){
   const b=resting.getPoint(u).sub(root);
   const length=lerp(a.sub(root).length(),b.length(),t);
   a.normalize().lerp(b.normalize(),t).setLength(length).add(root);
  }
  const wave=cos(2*PI*u*n),arc=sin(PI*v);
  const p=a.sub(root).multiplyScalar(v-.0047*(1-wave)*v**7).add(root);
  // The skin leaves the socket steeply and settles into a shallow fan.
  p.x+=arc*lerp(.4-.7*u,.65-.43*u,t);
  const shoulder=(side>0?3.16:0)*(1-Math.exp(-9*v))*(1-v)**2;
  const stowed=arc*(-.96+.64*u-.58*arc*(1-u))+u*19*v*(1-v)**4+shoulder;
  const {x,y,z}=camber.getPoint(v);
  p.y+=lerp(stowed,x*(1-u)**2+2*y*u*(1-u)+z*u*u,t);
  // Keep the intermediate arc on the free side of the common support
  // plane. Both rest poses and the socket remain exactly unchanged.
  p.y+=5.4*t*(1-t)*v*v;
  const rise=lerp(2.26,.95,t)*(1-Math.max(0,1-v/.15)**1.5)*(1-v)**3;
  p.z+=side*(rise+.31*(1-t)*shoulder+t*arc*(1-2*u)*3.5*(1-v)**3+arc*lerp(1.36+1.85*u,.45+.97*u,t)+.033*wave*sin(.94*PI*v)*T.MathUtils.smoothstep(v,.03,.32));
  return p;
 };
}
type Point=ReturnType<typeof surface>;

function ray(out:T.BufferAttribute,k:number,start:number,point:Point,branch:boolean,margin:boolean){
 const steps=branch?4:9,sides=branch?5:7;
 const path=Array.from({length:steps+1},(_,i)=>{
  const v=branch?.57+.43*i/steps:i/steps;
  return point(rayStation(n,start,v),v);
 });
 const axis=new V(),normal=new V(0,0,1),bitangent=new V(),q=new V();
 for(let i=0;i<=steps;i++){
  axis.subVectors(path[Math.min(i+1,steps)],path[Math.max(i-1,0)]).normalize();
  bitangent.crossVectors(axis,normal).normalize();normal.crossVectors(bitangent,axis);
  const at=k+start+1+i*sides;
  const radius=branch?lerp(.264,.106,i/steps):lerp(margin?.764:.563,margin?.237:.161,i/steps);
  for(let j=0;j<sides;j++){
   const theta=j*2*PI/sides;
   q.copy(path[i]).addScaledVector(normal,radius*cos(theta)).addScaledVector(bitangent,radius*sin(theta));
   out.setXYZ(at+j,q.x,q.y,q.z);
  }
  if(!i||i===steps){
   q.copy(path[i]).addScaledVector(axis,(i?1:-1)*radius*.45);
   out.setXYZ(i?at+sides:at-1,q.x,q.y,q.z);
  }
 }
}

function loft(out:T.BufferAttribute,k:number,point:Point){
 for(let j=0;j<half;j++){
  const u=Math.floor(j/11)/(5*n),v=(j%11)/10;
  const a=point(u,v);
  const du=point(Math.min(1,u+.38/n),v).sub(point(Math.max(0,u-.38/n),v));
  const dv=point(u,Math.min(1,v+.1)).sub(point(u,Math.max(0,v-.1)));
  const h=du.cross(dv).normalize().multiplyScalar(.316*(1-.687*v)+.043*cos(2*PI*u*n)*T.MathUtils.smoothstep(v,.04,.48));
  out.setXYZ(k+j,a.x+h.x,a.y+h.y,a.z+h.z);
  out.setXYZ(k+j+half,a.x-h.x,a.y-h.y,a.z-h.z);
 }
 let i=2*half;
 for(let j=0;j<=n;j++){
  const margin=j===0||j===n;
  ray(out,k,i,point,false,margin);
  i+=72;
  if(!margin)for(let m=0;m<2;m++){
   ray(out,k,i,point,true,false);
   i+=27;
  }
 }
}

function finish(g:T.BufferGeometry,count:number,half:number){
 g.computeVertexNormals();
 const p=g.attributes.position,norm=g.attributes.normal,idx=g.index!;
 const q=new V(),d=new V(),h=new V(),rims=new Map<number,T.Vector3>();
 for(let i=0;i<idx.count;i+=3){
  const a=idx.getX(i),b=idx.getX(i+1),c=idx.getX(i+2);
  const lo=Math.min(a,b,c)%count,hi=Math.max(a,b,c)%count;
  if(lo>=half||hi<half||hi>=2*half)continue;
  q.fromBufferAttribute(p,a);d.fromBufferAttribute(p,b).sub(q);h.fromBufferAttribute(p,c).sub(q);
  d.cross(h).normalize();
  for(const j of [a,b,c]){
   if(!rims.has(j))rims.set(j,new V());
   rims.get(j)!.add(d);
  }
 }
 for(const [j,tangent] of rims){
  const k=j%count<half?j+half:j-half;
  d.fromBufferAttribute(p,j).sub(q.fromBufferAttribute(p,k)).normalize();
  tangent.addScaledVector(d,-tangent.dot(d)).normalize();
  d.addScaledVector(tangent,.59).normalize();
  norm.setXYZ(j,d.x,d.y,d.z);
 }
 // The rim and the two sides share indices. Project a sharp corner
 // normal into all of its incident outward half-spaces.
 const normals:T.Vector3[]=[],at:number[]=[];
 for(let i=0;i<idx.count;i+=3){
  const a=idx.getX(i),b=idx.getX(i+1),c=idx.getX(i+2);
  if(a%count>=2*half)continue;
  q.fromBufferAttribute(p,a);d.fromBufferAttribute(p,b).sub(q);h.fromBufferAttribute(p,c).sub(q);
  normals.push(d.cross(h).normalize().clone());at.push(a,b,c);
 }
 for(let pass=0;pass<30;pass++){
  let done=true;
  for(let i=0;i<at.length;i++){
   const a=at[i],f=normals[Math.floor(i/3)];
   d.fromBufferAttribute(norm,a);
   const dot=d.dot(f);
   if(dot>=.155)continue;
   d.addScaledVector(f,.171-dot).normalize();
   norm.setXYZ(a,d.x,d.y,d.z);done=false;
  }
  if(done)break;
 }

 // A narrow fold can meet three incompatible corner constraints.
 // Bound the interpolated face-centre normal directly in that case.
 for(let pass=0;pass<8;pass++){
  let done=true;
  for(let i=0;i<normals.length;i++){
   const a=at[3*i],b=at[3*i+1],c=at[3*i+2],axis=normals[i];
   q.fromBufferAttribute(norm,a).add(d.fromBufferAttribute(norm,b)).add(h.fromBufferAttribute(norm,c));
   const score=q.normalize().dot(axis);
   if(score>=.372)continue;
   q.multiplyScalar(-score).add(axis).multiplyScalar(.442-score);
   for(const k of [a,b,c]){
    h.fromBufferAttribute(norm,k).add(q).normalize();
    norm.setXYZ(k,h.x,h.y,h.z);
   }
   done=false;
  }
  if(done)break;
 }
 g.computeBoundingBox();g.computeBoundingSphere();
}

// Call only for the v3 pectoral member. Pose is a manual rest-space
// control, independent of camera state, lighting and subsequent rotation.
export function carpPectoral(g:T.BufferGeometry,pose=0){
 if(!Number.isFinite(pose)||!(pose>=0&&pose<=1)||signature(g)!==(issued.get(g)??217755935))return false;
 const out=g.attributes.position as T.BufferAttribute;
 loft(out,0,surface(-1,pose));loft(out,count,surface(1,pose));
 out.needsUpdate=true;
 finish(g,count,half);
 issued.set(g,signature(g)!);
 return true;
}


// The end caps turn faster than the adjacent ray. Reconcile the
// averaged normals with all incident faces without moving the tips.
function alignFinTips(id:string,g:T.BufferGeometry){
 if(id!=="fish-tail"&&id!=="fish-pelvic"&&id!=="fish-pectoral")return 0;
 const f=fins.indexOf(id),n=spans[f],per=fanCount(n),web=webCount(n);
 const {position:p,normal}=g.attributes,idx=g.index;
 if(!idx||!p||p.count!==(f>=3?2:1)*per||normal?.count!==p.count)return 0;
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),v=new T.Vector3();
 let changed=0;
 for(let pass=0;pass<6;pass++){
  const previous=changed;
  for(let k=0;k<idx.count;k+=3){
   const i=idx.getX(k);
   if(i%per<web)continue;
   a.fromBufferAttribute(p,i);
   b.fromBufferAttribute(p,idx.getX(k+1)).sub(a);
   c.fromBufferAttribute(p,idx.getX(k+2)).sub(a);
   b.cross(c).normalize();
   for(let j=0;j<3;j++){
    const h=idx.getX(k+j);
    v.fromBufferAttribute(normal,h);
    const d=v.dot(b);
    if(d>=.074)continue;
    v.addScaledVector(b,.093-d).normalize();
    normal.setXYZ(h,v.x,v.y,v.z);changed++;
   }
  }
  if(previous===changed)break;
 }
 if(changed)normal.needsUpdate=true;
 return changed;
}

export function bendFan(id:string,g:T.BufferGeometry,pose:(g:T.BufferGeometry)=>void){
 const f=fins.indexOf(id);
 if(f<0)return false;
 const per=fanCount(spans[f]),offset=webCount(spans[f])/2;
 pose(g);
 relaxWeb(g,per,offset);
 finish(g,per,offset);
 alignFinTips(id,g);
 return true;
}

// Near the tip of a folded ray the neutral surface can turn faster than
// the row spacing. Project only the few prisms whose cross-wall direction
// is too oblique after bending. Use the gradient of n·d for the two faces
// together, distributing the correction across all six vertices. This
// keeps total position fixed and never removes a thin triangle.
function relaxWeb(g:T.BufferGeometry,per:number,half:number){
 const p=g.attributes.position,index=g.index!.array;
 const a=new V(),b=new V(),c=new V(),across=new V(),edge=new V(),face=new V();
 const grad=new V(),radial=new V(),da=new V(),db=new V(),dc=new V();
 const move=(i:number,d:T.Vector3,r:number)=>p.setXYZ(i,p.getX(i)+r*d.x,p.getY(i)+r*d.y,p.getZ(i)+r*d.z);
 for(let pass=0;pass<24;pass++){
  let stable=true;
  for(let k=0;k<index.length;k+=3){
   const x=index[k],y=index[k+1],z=index[k+2];
   const lo=Math.min(x,y,z)%per,hi=Math.max(x,y,z)%per;
   if(hi>=2*half||lo<half&&hi>=half)continue;
   const offset=hi<half?half:-half;
   a.fromBufferAttribute(p,x);b.fromBufferAttribute(p,y);c.fromBufferAttribute(p,z);
   across.copy(a).add(b).add(c).sub(edge.fromBufferAttribute(p,x+offset))
     .sub(edge.fromBufferAttribute(p,y+offset)).sub(edge.fromBufferAttribute(p,z+offset));
   b.sub(a);c.sub(a);
   face.crossVectors(b,c);
   const area=face.length(),wall=across.length();
   const dot=face.normalize().dot(across.normalize());
   if(dot>=.745)continue;
   grad.copy(across).addScaledVector(face,-dot).divideScalar(area);
   radial.copy(face).addScaledVector(across,-dot).divideScalar(wall);
   da.crossVectors(edge.subVectors(b,c),grad).add(radial);
   db.crossVectors(c,grad).add(radial);
   dc.crossVectors(grad,b).add(radial);
   const length=da.lengthSq()+db.lengthSq()+dc.lengthSq()+3*radial.lengthSq();
   // At an almost degenerate fold the linearisation is unreliable.
   // Bound total six-point displacement and reject an invalid gradient.
   if(!Number.isFinite(length)||length<1e-12)throw Error("鳍膜局部梯度无效");
   const t=Math.min((.756-dot)/length,0.014/Math.sqrt(length));
   move(x,da,t);move(y,db,t);move(z,dc,t);
   move(x+offset,radial,-t);move(y+offset,radial,-t);move(z+offset,radial,-t);
   stable=false;
  }
  if(stable)return;
  if(pass===23)throw Error("鳍膜局部校正未收敛");
 }
}
