import * as T from "three";

const V=T.Vector3;
const {min,max,abs}=Math;
const {clamp}=T.MathUtils;
type Point=[number,number,number];
export const maxCurveSegments=16;
// V1 stores the final rest-space stations, never cursor pixels or camera pose.
// Tuple layout makes "curve" the only new key in the portable JSON whitelist.
export type CurveRecipe=[1,Point,number,number,Point[]]; // version, up, half, depth, stations
export type CurveSegment={
 a:T.Vector3;b:T.Vector3;along:T.Vector3;side:T.Vector3;vertical:T.Vector3;
 start:number;length:number;entryCos:number;exitCos:number;cell:T.Plane[];
};
export type CurvedPath={
 nodes:T.Vector3[];normal:T.Vector3;length:number;half:number;depth:number;
 segments:CurveSegment[];cells:T.Plane[][];recipe:CurveRecipe;
};
const finite=(p:T.Vector3)=>[p.x,p.y,p.z].every(x=>Number.isFinite(x)&&abs(x)<=1e6);
const tuple=(v:unknown):v is Point=>Array.isArray(v)&&v.length===3&&
 [v[0],v[1],v[2]].every(k=>Number.isFinite(k)&&abs(k)<=1e6);
function plane(n:T.Vector3,p:T.Vector3,k=0){
 return new T.Plane(n,k-n.dot(p)).normalize();
}

// Reject a self-crossing trace before simplification could erase a loop.
// Work in the common projection even when the return passes at another depth.
function simple(points:T.Vector3[],n:T.Vector3,eps:number){
 const u=points[1].clone().sub(points[0]).projectOnPlane(n).normalize();
 const v=new V().crossVectors(n,u);
 const p=points.map(q=>new T.Vector2(q.dot(u),q.dot(v)));
 const cross=(a:T.Vector2,b:T.Vector2,c:T.Vector2)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
 for(let i=0;i+1<p.length;i++){
  const a=p[i],b=p[i+1],l=a.distanceTo(b);
  if(l<=eps)return false;
  if(i&&abs(cross(p[i-1],a,b))<=eps*l&&
     (a.x-p[i-1].x)*(b.x-a.x)+(a.y-p[i-1].y)*(b.y-a.y)<0)return false;
  for(let j=i+2;j+1<p.length;j++){
   const c=p[j],d=p[j+1];
   if(max(a.x,b.x)+eps<min(c.x,d.x)||max(c.x,d.x)+eps<min(a.x,b.x)||
      max(a.y,b.y)+eps<min(c.y,d.y)||max(c.y,d.y)+eps<min(a.y,b.y))continue;
   const x=cross(a,b,c),y=cross(a,b,d),z=cross(c,d,a),w=cross(c,d,b);
   const h=eps*c.distanceTo(d);
   if((min(x,y)<=eps*l&&max(x,y)>=-eps*l)&&(min(z,w)<=h&&max(z,w)>=-h))return false;
  }
 }
 return true;
}

// Keep actual ray hits. The two endpoints are always retained. A bounded
// priority subdivision avoids assigning one tiny prism to every pointer event.
function reduce(points:T.Vector3[],tol:number){
 if(points.length<=maxCurveSegments+1)return points;
 const keys=[0,points.length-1],foot=new V(),line=new T.Line3();
 for(;;){
  let best=0,at=0,insert=0;
  for(let i=1;i<keys.length;i++){
   const l=keys[i-1],r=keys[i];
   line.set(points[l],points[r]);
   for(let j=l+1;j<r;j++){
    const d=line.closestPointToPoint(points[j],true,foot).distanceToSquared(points[j]);
    if(d>best){best=d;at=j;insert=i}
   }
  }
  if(best<=tol*tol&&keys.length>2)break;
  if(keys.length>maxCurveSegments){
   // Don't silently replace a complicated path by a different stroke.
   if(best>16*tol*tol)return;
   break;
  }
  if(keys.length===2&&best<=tol*tol){keys.splice(1,0,points.length>>1);break}
  keys.splice(insert,0,at);
 }
 return keys.map(i=>points[i]);
}

// The projected upper footprints are convex quadrilaterals (triangles
// at the tips). Separating axes also reject a near return onto an old leg.
function separated(a:T.Vector3[],b:T.Vector3[],n:T.Vector3,eps:number){
 const axis=new V();
 for(const poly of [a,b])for(let i=0;i<poly.length;i++){
  axis.subVectors(poly[(i+1)%poly.length],poly[i]).cross(n);
  if(axis.lengthSq()<eps*eps)continue;
  axis.normalize();
  let lo=Infinity,hi=-Infinity,left=Infinity,right=-Infinity;
  for(const p of a){const t=p.dot(axis);lo=min(lo,t);hi=max(hi,t)}
  for(const p of b){const t=p.dot(axis);left=min(left,t);right=max(right,t)}
  if(hi+eps<left||right+eps<lo)return true;
 }
 return false;
}

function build(nodes:T.Vector3[],normal:T.Vector3,depth:number,width:(length:number)=>number,
 fit:boolean,far?:number):CurvedPath|undefined{
 const count=nodes.length-1;
 if(count<2||count>maxCurveSegments||!nodes.every(finite)||!finite(normal)||
    abs(normal.lengthSq()-1)>1e-10||!(depth>0&&depth<=1e6))return;
 const eps=max(1,...nodes.map(p=>p.length()))*2**-20;
 if(depth<eps||!simple(nodes,normal,eps))return;
 const ts:T.Vector3[]=[],bs:T.Vector3[]=[],lens:number[]=[],rise:number[]=[];
 const cuts:T.Plane[]=[],offsets:T.Vector3[]=[],shear:number[]=[];
 let length=0;
 for(let i=0;i<count;i++){
  const d=nodes[i+1].clone().sub(nodes[i]),h=d.dot(normal);
  d.addScaledVector(normal,-h);
  const l=d.length();
  if(!(l>eps)||abs(h)>2.5*l)return;
  ts.push(d.normalize());bs.push(new V().crossVectors(normal,d));
  length+=l;lens.push(l);rise.push(h/l);
 }
 let half=width(length);
 if(!(half>eps&&half<=min(1e6,length*.12000001)))return;
 for(let i=0;i<=count;i++){
  const before=ts[max(0,i-1)],after=ts[min(i,count-1)];
  const joint=before.clone().add(after).normalize(),cos=joint.dot(after);
  if(cos<.25)return;
  cuts.push(plane(joint,nodes[i]));
  const m=new V().crossVectors(normal,joint);
  offsets.push(m.clone().divideScalar(cos));
  if(i===count)break;
  // G_i = rise_i*t_i + shear_i*b_i. Its projection onto the joint
  // direction m must agree on both sides. This makes the ENTIRE floor
  // and both inclined boundaries coincide, even at different heights.
  shear.push(i===0?0:shear[i-1]+
   (rise[i-1]*before.dot(m)-rise[i]*after.dot(m))/cos);
 }
 const center=.5*(min(...shear)+max(...shear));
 const gradients=ts.map((t,i)=>t.clone().multiplyScalar(rise[i]).addScaledVector(bs[i],shear[i]-center));
 if(gradients.some(g=>g.lengthSq()>9))return;
 function safe(w:number){
  const footprints:T.Vector3[][]=[];
  for(let i=0;i<count;i++){
   const a=nodes[i],b=nodes[i+1],u=offsets[i],v=offsets[i+1];
   // A positive longitudinal interval is required on both margins.
   if(w*(abs(u.dot(ts[i]))+abs(v.dot(ts[i])))>=.9*lens[i])return false;
   const l=i===0?0:w,r=i+1===count?0:w;
   const quad=[a.clone().addScaledVector(u,l),b.clone().addScaledVector(v,r),
    b.clone().addScaledVector(v,-r),a.clone().addScaledVector(u,-l)];
   for(let j=0;j<i-1;j++)if(!separated(footprints[j],quad,normal,eps))return false;
   footprints.push(quad);
  }
  return true;
 }
 if(!safe(half)){
  if(!fit)return;
  let lo=half/8,hi=half;
  if(lo<=eps||!safe(lo))return;
  for(let k=0;k<14;k++){
   const mid=.5*(lo+hi);
   if(safe(mid))lo=mid;else hi=mid;
  }
  half=lo;
 }
 // Cover the furthest support at 100%, including the transverse tilt
 // at a mitre. A restored recipe already contains this correction.
 if(far!==undefined){
  for(let i=0;i<count;i++)for(const j of [i,i+1]){
   const high=nodes[j].dot(normal)+half*abs(gradients[i].dot(offsets[j]));
   depth=max(depth,high-far);
  }
  depth*=1.0001;
  if(!(depth<=1e6))return;
 }
 const segments:CurveSegment[]=[],cells:T.Plane[][]=[];
 let start=0;
 for(let i=0;i<count;i++){
  const a=nodes[i],b=nodes[i+1],along=ts[i],side=bs[i],vertical=normal.clone().sub(gradients[i]);
  const entry=cuts[i].clone(),exit=cuts[i+1].clone().negate();
  // Indices 0 and 1 only partition the sweep. NEVER generate caps on
  // them. Indices 2..5 bound both sides and index 6 is the floor.
  const cell=[entry,exit];
  for(const sign of [-1,1]){
   const axis=side.clone().multiplyScalar(sign);
   cell.push(plane(axis.clone().addScaledVector(vertical,.71*half/depth),a,half));
   // A single terminal taper reaches its full width at the first joint.
   // The intervening stations never shrink back to zero.
   if(i===0)cell.push(plane(axis.addScaledVector(exit.normal,-half/exit.distanceToPoint(a)),a));
   else if(i===count-1)cell.push(plane(axis.addScaledVector(entry.normal,-half/entry.distanceToPoint(b)),b));
   else cell.push(plane(axis,a,half));
  }
  cell.push(plane(vertical.clone(),a,depth));
  if(cell.some(f=>!finite(f.normal)||abs(f.normal.lengthSq()-1)>1e-9||!Number.isFinite(f.constant)))return;
  segments.push({a,b,along,side,vertical,start,length:lens[i],
   entryCos:entry.normal.dot(along),exitCos:-exit.normal.dot(along),cell});
  cells.push(cell);start+=lens[i];
 }
 return {nodes,normal,length,depth,half,cells,segments,
  recipe:[1,normal.toArray(),half,depth,nodes.map(p=>p.toArray())]};
}

// Caller supplies consecutive visible contacts on ONE undeformed member.
// Straight gestures can stay on the existing nine-plane incision route.
export function curvedPath(points:readonly T.Vector3[],eye:T.Vector3,
 support:(normal:T.Vector3)=>number,reach:number,spread:number):CurvedPath|undefined{
 if(points.length<3||points.length>1024||!finite(eye)||!points.every(finite)||
    !Number.isFinite(reach)||!Number.isFinite(spread))return;
 const center=new V();
 for(const p of points)center.add(p);
 const n=eye.clone().sub(center.divideScalar(points.length)).normalize();
 if(n.lengthSq()<.99)return;
 const raw:T.Vector3[]=[];
 let high=-Infinity,length=0;
 const eps=max(1,...points.map(p=>p.length()))*2**-20;
 for(const p of points){
  const prior=raw[raw.length-1];
  if(prior&&prior.distanceToSquared(p)<=eps*eps)continue;
  if(prior)length+=p.clone().sub(prior).projectOnPlane(n).length();
  high=max(high,p.dot(n));raw.push(p.clone());
 }
 if(raw.length<3||!simple(raw,n,eps))return;
 const far=support(n.clone()),available=high-far;
 if(!Number.isFinite(far)||!(available>eps))return;
 const percent=clamp(reach,2,100),factor=clamp(spread,3,24)*.005;
 const width=(l:number)=>min(l,available*1.65)*factor;
 const nodes=reduce(raw,max(eps*4,length*.002,width(length)*.11));
 if(!nodes)return;
 return build(nodes,n,available*percent*.01,width,true,percent===100?far:undefined);
}

export function restoreCurvedPath(data:unknown):CurvedPath|undefined{
 if(!Array.isArray(data)||data.length!==5||data[0]!==1)return;
 const [,up,half,depth,points]=data;
 if(!tuple(up)||!Number.isFinite(half)||!Number.isFinite(depth)||!Array.isArray(points)||
    points.length<3||points.length>maxCurveSegments+1)return;
 const nodes:T.Vector3[]=[];
 for(const p of points){if(!tuple(p))return;nodes.push(new V(...p))}
 return build(nodes,new V(...up),depth,()=>half,false);
}

// Supply these extra limits ONLY to the negative cap of cell[faceIndex].
// Independent Float32 triangulations of two caps can round a shared edge
// apart. Let each cap reach a few ULPs past its internal partition, never
// past a real terminal, rail, floor or earlier cut. This is raster and ray
// coverage, not a welded export. The exact subtraction cells stay immutable.
export function curveFaceBounds(path:CurvedPath,segmentIndex:number,faceIndex:number,guard=true):T.Plane[]{
 const segment=path.segments[segmentIndex];
 if(!segment||!Number.isInteger(faceIndex)||faceIndex<2||faceIndex>=segment.cell.length)
  throw new RangeError("Invalid exposed curve face");
 const result:T.Plane[]=[];
 for(let k=0;k<segment.cell.length;k++){
  if(k===faceIndex)continue;
  const f=segment.cell[k].clone();
  const joint=segmentIndex+k;
  if(guard&&k<2&&joint>0&&joint<path.segments.length){
   const radius=max(1,path.nodes[joint].length()+path.half+path.depth);
   const pitch=min(path.segments[joint-1].length,path.segments[joint].length);
   f.constant+=min(radius*2**-22,.0001*path.half,.0001*path.depth,.00001*pitch);
  }
  result.push(f);
 }
 return result;
}

// Write normalized arc length, signed transverse distance and signed height
// above the centreline into out. Return the chosen segment index. For points
// beyond either end x is allowed outside [0,1] for finite displacement masks.
export function locateCurve(path:CurvedPath,p:T.Vector3,out:T.Vector3):number{
 let best=Infinity,chosen=0,u=0,v=0,z=0;
 for(let i=0;i<path.segments.length;i++){
  const s=path.segments[i],x=p.x-s.a.x,y=p.y-s.a.y,h=p.z-s.a.z;
  const t=x*s.along.x+y*s.along.y+h*s.along.z,w=x*s.side.x+y*s.side.y+h*s.side.z;
  const d=max(0,-t,t-s.length);
  const left=s.cell[0].distanceToPoint(p)/s.entryCos,right=s.cell[1].distanceToPoint(p)/s.exitCos;
  const within=left>=0&&right>=0;
  const score=within?w*w:w*w+d*d+1e-14;
  const covered=within&&abs(w)<=path.half;
  if(!covered&&score>=best)continue;
  const span=left+right;
  const f=span>1e-8*s.length?left/span:t/s.length;
  best=score;chosen=i;u=(s.start+s.length*f)/path.length;v=w;
  z=x*s.vertical.x+y*s.vertical.y+h*s.vertical.z;
  if(covered)break;
 }
 out.set(u,v,z);return chosen;
}
