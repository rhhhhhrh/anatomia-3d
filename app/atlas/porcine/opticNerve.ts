import * as T from "three";
import {mottle} from "./eyeFinish";
import {add,point,ry,rz,smooth,tint,turn,type Materials} from "./eyeGeometry";

export const discX=.135,discY=-.163;
const V=T.Vector3,rows=50,cols=34;
const {sin,cos}=Math;

// Keep the existing attachment, guide coordinates, centreline and end.
// At the root, distribute the turn over several rows. A tight Frenet
// sweep makes the inner side of the first few rings pass through itself.
function pathFrames(){
 const curve=new T.CatmullRomCurve3([
  point([discX,discY,-.937]),point([.19,-.17,-1.014]),point([.47,-.148,-1.081]),
  point([.96,-.11,-1.075]),point([1.31,-.058,-1.021])]);
 const {tangents,normals,binormals}=curve.computeFrenetFrames(rows,false);
 const root=new V(discX,discY/ry**2,-.937/rz**2).normalize();
 const turn=new T.Quaternion().setFromUnitVectors(root,tangents[10]);
 return tangents.map((direction,i)=>{
  const u=Math.min(1,i/10);
  const tangent=i>=10?direction:root.clone().applyQuaternion(new T.Quaternion().slerp(turn,u+.48*u*u*(1-u)));
  const q=new T.Quaternion().setFromUnitVectors(direction,tangent);
  return {center:curve.getPointAt(i/rows),x:normals[i].negate().applyQuaternion(q),
   y:binormals[i].applyQuaternion(q),tangent};
 });
}
let path:ReturnType<typeof pathFrames>|undefined;
const frames=()=>path??=pathFrames();

function sectionRadius(a:number,t:number){
 const strand=mottle(4*t,4*cos(a)+t,4*sin(a));
 const root=1-smooth(t/.143),shaft=smooth((t-.083)/.146);
 const lay=.074*cos(2*a+2.2*t)+.047*sin(4*a-6*t)+.044*strand;
 const wave=.023*sin(11*a+3.2*t+.56*strand)+.017*cos(7*a-2.7*t);
 const squeeze=.047*sin(8.5*t+.41)+.023*sin(19*t-1)+.03*strand;
 const lip=.049*smooth((t-.909)/.055)-.087*smooth((t-.961)/.039);
 return .111*(1+.26*root+.035*cos(3*a)*root+shaft*(lay+wave+squeeze+lip));
}

const straw=tint(0xe5bf89),cream=tint(0xefd7aa),border=tint(0x97613f),veil=tint(0xd8aa76);
// Transport an optical grain in the same cross-section frame used by the
// shaft. The terminal face and arbitrary planar sections share it. These
// tonal variations do not introduce separate anatomical structures.
export function opticColour(q:T.Vector3,out:T.Color){
 const list=frames();
 // Interpolate the two enclosing ring frames, including for a nearly
 // longitudinal slice. The centreline is curved at the scleral end.
 let i=0,t0=0,s=0;
 for(let j=0;j<=rows;j++){
  const {center:c,tangent:n}=list[j];
  const t1=(q.x-c.x)*n.x+(q.y-c.y)*n.y+(q.z-c.z)*n.z;
  if(t1<=0||j===rows){
   i=Math.max(0,j-1);
   s=j===0?0:t1>=0?1:t0/(t0-t1);
   break;
  }
  t0=t1;
 }
 const a=list[i],b=list[i+1],t=(i+s)/rows;
 const dx=q.x-a.center.x*(1-s)-b.center.x*s,dy=q.y-a.center.y*(1-s)-b.center.y*s;
 const dz=q.z-a.center.z*(1-s)-b.center.z*s;
 const u=(dx*a.x.x+dy*a.x.y+dz*a.x.z)*(1-s)+(dx*b.x.x+dy*b.x.y+dz*b.x.z)*s;
 const v=(dx*a.y.x+dy*a.y.y+dz*a.y.z)*(1-s)+(dx*b.y.x+dy*b.y.y+dz*b.y.z)*s;
 const r=sectionRadius(Math.atan2(v,u),t),depth=Math.hypot(u,v)/r;
 const coarse=mottle(26*u+.8*t,25*v+.4*t,2.25*t);
 const fleck=mottle(81*u+.44*coarse,84*v-.24*coarse,5*t);
 const coat=smooth((depth+.052*coarse-.69)/.197);
 const edge=smooth((depth-.92)/.075);
 const fold=smooth(1-Math.abs(depth-.758+.056*coarse)*13);
 const shade=.929+.179*coarse+.182*fleck-.146*fold;
 return out.copy(straw).lerp(cream,smooth(.54+.58*fleck+.38*coarse))
  .lerp(border,.817*coat).lerp(veil,.74*edge).multiplyScalar(shade);
}

export function opticNerve(rear:T.Group,m:Materials){
 const list=frames(),q=new V(),colour=new T.Color(),pale=tint(0xd3b792),warm=tint(0x946040);
 const xyz=[],rgb=[],uv=[],tri=[];
 for(let j=0;j<=rows;j++){
  const t=j/rows,{center,x,y}=list[j];
  for(let i=0;i<=cols;i++){
   const a=(i%cols)*turn/cols,r=sectionRadius(a,t);
   q.copy(center).addScaledVector(x,r*cos(a)).addScaledVector(y,r*sin(a));
   // The first ring beds into the thickness of the scleral coat. The
   // flare stays outside the inner lining, also on the guided model.
   if(!j)q.multiplyScalar(.9958/Math.hypot(q.x,q.y/ry,q.z/rz));
   const lay=mottle(3.94*t,5*cos(a)+t,5*sin(a));
   const fibre=mottle(8.22*t,12*cos(a)+1.26*t,12*sin(a));
   const pulse=cos(14*a+4.8*t+1.29*lay);
   const seam=smooth(.163-.86*fibre+.28*lay);
   const light=.931+.138*lay+.124*fibre+.115*pulse-.101*seam;
   colour.copy(pale).lerp(warm,.236+.149*lay+.144*seam)
    .lerp(cream,.33*(1-smooth(t/.155))).multiplyScalar(light);
   xyz.push(q.x,q.y,q.z);rgb.push(colour.r,colour.g,colour.b);uv.push(t,i/cols);
   if(j===rows||i===cols)continue;
   const a0=j*(cols+1)+i,b=a0+cols+1;
   tri.push(a0,b,a0+1,b,b+1,a0+1);
  }
 }
 const tube=new T.BufferGeometry();
 tube.setAttribute("position",new T.Float32BufferAttribute(xyz,3));
 tube.setAttribute("color",new T.Float32BufferAttribute(rgb,3));
 tube.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
 tube.setIndex(tri);tube.computeVertexNormals();
 const {position:p,normal:n}=tube.attributes;
 const v=new V();
 for(let j=0;j<=rows;j++){
  const k=j*(cols+1);
  v.fromBufferAttribute(n,k).add(q.fromBufferAttribute(n,k+cols)).normalize();
  n.setXYZ(k,v.x,v.y,v.z);n.setXYZ(k+cols,v.x,v.y,v.z);
 }
 add(rear,tube,m.nerve,"nerve");
 // Reuse the real terminal ring. The relief recedes on the preceding
 // shaft rows, so this closing plane remains coplanar down to its centre.
 const {center}=list[rows],rings=15;
 xyz.length=rgb.length=tri.length=uv.length=0;
 for(let j=0;j<=rings;j++)for(let k=0;k<(j<rings?cols:1);k++){
  const a=k*turn/cols,t=j/rings,index=j*cols+k,next=j*cols+(k+1)%cols;
  q.fromBufferAttribute(p,p.count-1-k).lerp(center,t);
  opticColour(q,colour);
  xyz.push(q.x,q.y,q.z);rgb.push(colour.r,colour.g,colour.b);
  uv.push(.5+.5*(1-t)*cos(a),.5+.5*(1-t)*sin(a));
  if(j===rings-1)tri.push(index,next,rings*cols);
  else if(j<rings)tri.push(index,next,index+cols,next,next+cols,index+cols);
 }
 const tip=new T.BufferGeometry();
 tip.setAttribute("position",new T.Float32BufferAttribute(xyz,3));
 tip.setAttribute("color",new T.Float32BufferAttribute(rgb,3));
 tip.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
 tip.setIndex(tri);tip.computeVertexNormals();
 add(rear,tip,m.nerve,"nerve");
}

// A cutting companion built from the displayed shaft AND its real end
// triangles. Only the hidden root needs closing. Keep its averaged pole
// in double precision so a plane through it cannot leave a sliver.
export function opticSolid(shaft:T.BufferGeometry,tip:T.BufferGeometry){
 const p=shaft.attributes.position,q=tip.attributes.position,root=p.count+q.count;
 const xyz=new Float64Array((root+1)*3),indices=Array.from(shaft.index!.array);
 xyz.set(p.array);xyz.set(q.array,p.count*3);
 for(const k of tip.index!.array)indices.push(p.count+k);
 const center=new V(),v=new V();
 for(let i=0;i<cols;i++){
  center.add(v.fromBufferAttribute(p,i));
  indices.push(root,i,i+1);
 }
 center.multiplyScalar(1/cols).toArray(xyz,root*3);
 const g=new T.BufferGeometry();
 g.setAttribute("position",new T.BufferAttribute(xyz,3));g.setIndex(indices);
 return g;
}

// A section begins with vertices on its perimeter only. Bisect long
// shared diagonals in pairs, leaving every original boundary edge in
// place. This gives the core real vertices in CPU and GPU renderers.
export function sampleOpticCut(g:T.BufferGeometry){
 const p=g.attributes.position,n=new V().fromBufferAttribute(g.attributes.normal,0);
 const points=Array.from({length:p.count},(_,i)=>new V().fromBufferAttribute(p,i));
 const ix=Array.from(g.index!.array),limit=p.count+1280;
 const next=(i:number)=>i%3===2?i-2:i+1;
 const u=new V(),v=new V();
 const area=(a:T.Vector3,b:T.Vector3,c:T.Vector3)=>u.subVectors(b,a).cross(v.subVectors(c,a)).dot(n);
 function safe(k:number,h:T.Vector3){
  const a=points[ix[k]],b=points[ix[next(k)]],c=points[ix[next(next(k))]];
  const min=area(a,b,c)*.22;
  return min>1e-11&&area(a,h,c)>min&&area(h,b,c)>min;
 }
 function divide(k:number,m:number){
  const l=next(k);
  ix.push(m,ix[l],ix[next(l)]);
  ix[l]=m;
 }
 for(let pass=0;pass<12&&points.length<limit;pass++){
  const count=points.length,edges=new Map<number,number>();
  const pairs:{i:number;j:number;d:number}[]=[];
  for(let i=0;i<ix.length;i++){
   const a=ix[i],b=ix[next(i)],d=points[a].distanceToSquared(points[b]);
   if(d<.02**2)continue;
   const j=edges.get(b*count+a);
   if(j===undefined)edges.set(a*count+b,i);
   else pairs.push({i,j,d});
  }
  const used=new Uint8Array(ix.length/3);
  for(const {i,j} of pairs.sort((a,b)=>b.d-a.d)){
   const a=Math.floor(i/3),b=Math.floor(j/3);
   if(used[a]||used[b])continue;
   const mid=points[ix[i]].clone().lerp(points[ix[next(i)]],.5);
   mid.set(Math.fround(mid.x),Math.fround(mid.y),Math.fround(mid.z));
   if(!safe(i,mid)||!safe(j,mid))continue;
   used[a]=used[b]=1;
   const id=points.push(mid)-1;
   divide(i,id);divide(j,id);
   if(points.length===limit)break;
  }
  if(points.length===count)break;
 }
 if(points.length===p.count)return;
 const normals=new Float32Array(points.length*3),xyz=new Float32Array(normals.length);
 for(let i=0;i<points.length;i++){
  n.toArray(normals,3*i);points[i].toArray(xyz,3*i);
 }
 g.setAttribute("position",new T.BufferAttribute(xyz,3));
 g.setAttribute("normal",new T.BufferAttribute(normals,3));
 g.setIndex(ix);
}
