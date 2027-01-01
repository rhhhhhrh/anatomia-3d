import type * as T from "three";
import type {Grip} from "./heldScale";

const N=101,PITCH=1.6,CX=50,CY=40;
const size=N*N;
const outside=-1000;
const clamp=(x:number)=>Math.min(1,Math.max(0,x));

// A low-resolution volume in the same glove coordinates as the pressure
// map. Each cell integrates the span above an occupied palm column, not
// the specimen's bounding box. It darkens surfaces facing the specimen,
// including the near sides of the curved fingers.
const W=37,SLAB=W*W,DEPTH=24,STEP=3*PITCH,Z0=-STEP*4;
const fieldSize=DEPTH*SLAB;
function soften(input:Float32Array,out:Float32Array,stride:number){
 // Two binomial passes per axis. A pair of empty border cells on each
 // side keeps footprints on adjacent rows and slices independent.
 for(let k=2;k<DEPTH-2;k++)for(let j=2;j<W-2;j++){
  const start=k*SLAB+j*W+2;
  for(let i=start;i<start+W-4;i++){
   out[i]=(6*input[i]+4*(input[i-stride]+input[i+stride])+input[i-2*stride]+input[i+2*stride])*.0625;
  }
 }
}

class Occlusion{
 private volume=new Float32Array(fieldSize);
 private work=new Float32Array(fieldSize);
 readonly sample:Uint16Array;
 private fraction:Float32Array;
 private splay:Float32Array;
 constructor(geometry:T.BufferGeometry){
  const {position:p,normal:n}=geometry.attributes;
  this.sample=new Uint16Array(p.count);
  this.fraction=new Float32Array(3*p.count);
  this.splay=new Float32Array(2*p.count);
  for(let i=0;i<p.count;i++){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
   // A point a little outside the glove samples the incident hemisphere.
   // Precompute it once so the CPU path needs only eight taps per vertex.
   const a=(x/PITCH+CX+4)/3+(n?.getX(i)??0);
   const b=(y/PITCH+CY+4)/3+(n?.getY(i)??0);
   const c=(z-Z0)/STEP+(n?.getZ(i)??1);
   const u=Math.floor(a),v=Math.floor(b),w=Math.floor(c);
   if(u<1||u>=W-2||v<1||v>=W-2||w<1||w>=DEPTH-2)continue;
   this.sample[i]=u+v*W+w*SLAB;
   this.fraction[3*i]=a-u;this.fraction[3*i+1]=b-v;this.fraction[3*i+2]=c-w;
   // Preserve the central supporting pad and avoid pushing the fingers
   // in towards the viewing aperture. The free sides stay almost still.
   const finger=clamp((z+1)/20);
   this.splay[2*i]=Math.sign(x)*finger*clamp((Math.abs(x)-20)/13);
   this.splay[2*i+1]=finger*clamp((y-17)/17);
  }
 }
 update(low:Float32Array,high:Float32Array,lift:number){
  const a=this.volume,b=this.work;
  a.fill(0);b.fill(0);
  for(let j=2;j<W-2;j++)for(let i=2;i<W-2;i++){
   const centre=(3*i-4)+N*(3*j-4);
   let floor=1000,roof=-1000,count=0;
   for(let y=-N;y<=N;y+=N)for(let k=centre+y-1;k<=centre+y+1;k++){
    if(low[k]===1000)continue;
    count++;
    if(low[k]<floor)floor=low[k];
    if(high[k]>roof)roof=high[k];
   }
   if(roof<=floor)continue;
   const from=(floor+lift-Z0)/STEP,to=(roof+lift-Z0)/STEP;
   const confidence=.36+.64*clamp(count*.17);
   const end=Math.min(DEPTH-3,Math.ceil(to));
   for(let k=Math.max(2,Math.floor(from));k<=end;k++){
    const span=Math.min(k+.5,to)-Math.max(k-.5,from);
    if(span>0)a[i+j*W+k*SLAB]=span*confidence;
   }
  }
  soften(a,b,1);soften(b,a,W);soften(a,b,SLAB);
  soften(b,a,1);soften(a,b,W);soften(b,a,SLAB);
 }
 read(i:number){
  const k=this.sample[i];if(!k)return 0;
  const f=this.fraction,x=f[3*i],y=f[3*i+1],z=f[3*i+2],a=this.volume;
  return this.interpolate(k,x,y,z,a);
 }
 // A moving pad can leave its precomputed hemisphere by several cells.
 sampleAt(p:T.Vector3,n:T.Vector3){
  const a=(p.x/PITCH+CX+4)/3+n.x,b=(p.y/PITCH+CY+4)/3+n.y,c=(p.z-Z0)/STEP+n.z;
  const u=Math.floor(a),v=Math.floor(b),w=Math.floor(c);
  if(u<1||u>=W-2||v<1||v>=W-2||w<1||w>=DEPTH-2)return 0;
  return this.interpolate(u+v*W+w*SLAB,a-u,b-v,c-w,this.volume);
 }
 private interpolate(k:number,x:number,y:number,z:number,a:Float32Array){
  const l=k+SLAB;
  return (1-z)*((1-y)*((1-x)*a[k]+x*a[k+1])+y*((1-x)*a[k+W]+x*a[k+W+1]))+
   z*((1-y)*((1-x)*a[l]+x*a[l+1])+y*((1-x)*a[l+W]+x*a[l+W+1]));
 }
 get direction(){return this.splay}
}

// Project the actual lower envelope into the moving glove's tangent
// frame. In particular a pair of separated lobes leaves an empty gap.
// All buffers live for the lifetime of one left glove, including on CPU.
export class SupportMap{
 // Optical contribution only. Dry bone, feather and instrument surfaces
 // can still compress the glove and cast an ordinary shadow.
 moisture=1;
 private upper=new Float32Array(size);
 private lower=new Float32Array(size);
 private contact=new Float32Array(size);
 private broad=new Float32Array(size);
 private work=new Float32Array(size);
 private original:Float32Array;
 private rest:Float32Array;
 private shade:Occlusion;
 private high=new Float32Array(size);
 // Retain the in-cell positions at each occupied end of a column. The
 // fingertip can then settle on the sampled skin instead of a grid point.
 private ends=new Int8Array(4*size);
 private affected:Uint8Array;
 private cells:Int32Array;
 private weight:Float32Array;
 private subX:Float32Array;
 private subY:Float32Array;
 constructor(private geometry:T.BufferGeometry){
  this.upper.fill(outside);
  const {position:p,color:c}=geometry.attributes;
  const len=p.count;
  this.original=new Float32Array(c.array);
  this.rest=new Float32Array(p.array);
  this.affected=new Uint8Array(len);
  this.shade=new Occlusion(geometry);
  this.weight=new Float32Array(len);
  this.cells=new Int32Array(len);
  this.subX=new Float32Array(len);this.subY=new Float32Array(len);
  for(let i=0;i<len;i++){
   const x=p.getX(i)/PITCH+CX,y=p.getY(i)/PITCH+CY;
   const a=Math.floor(x),b=Math.floor(y);
   if(a<1||a>N-3||b<1||b>N-3)continue;
   this.subX[i]=x-a;this.subY[i]=y-b;
   this.cells[i]=a+b*N;
   const k=Math.round(x)+Math.round(y)*N;
   this.upper[k]=Math.max(p.getZ(i),this.upper[k]);
  }
  const copy=this.upper.slice();
  for(let i=N+1;i<size-N-1;i++){
   if(copy[i]!==outside)continue;
   this.upper[i]=Math.max(copy[i-1],copy[i+1],copy[i-N],copy[i+N]);
  }
  for(let i=0;i<len;i++){
   const k=this.cells[i];
   if(!k)continue;
   const peak=this.upper[k+(this.subX[i]>.5?1:0)+(this.subY[i]>.5?N:0)];
   this.weight[i]=clamp(1-(peak-this.rest[i*3+2])*.1);
  }
  this.begin();
 }
 begin(){this.lower.fill(1000);this.high.fill(outside)}
 // Snapshot only the two contact envelopes. Subsequent displacements
 // are resolved from the rest glove and never from a previous warp.
 recall(){
  const lo=this.lower.slice(),hi=this.high.slice(),ends=this.ends.slice();
  return ()=>{this.lower.set(lo);this.high.set(hi);this.ends.set(ends)};
 }
 offer(x:number,y:number,z:number){
  const u=x/PITCH+CX,v=y/PITCH+CY,a=Math.round(u),b=Math.round(v);
  if(a<1||a>N-1||b<1||b>N-1)return outside;
  const k=a+b*N;
  if(z<this.lower[k]){
   this.lower[k]=z;
   this.ends[4*k]=Math.round((u-a)*252);this.ends[4*k+1]=Math.round((v-b)*252);
  }
  if(z>this.high[k]){
   this.high[k]=z;
   this.ends[4*k+2]=Math.round((u-a)*252);this.ends[4*k+3]=Math.round((v-b)*252);
  }
  return this.upper[k]-z;
 }
 get loaded(){return this.lower.some(x=>x!==1000)}
 // A single query per moving tip. Blend the approach direction over
 // nearby occupied columns while retaining the nearest distance. Empty
 // space between pieces contributes neither pressure nor attraction.
 bearing(x:number,y:number,z:number,r:number,out:T.Vector3){
  const x0=Math.max(1,Math.floor((x-r)/PITCH+CX)),x1=Math.min(N-1,Math.ceil((x+r)/PITCH+CX));
  const y0=Math.max(1,Math.floor((y-r)/PITCH+CY)),y1=Math.min(N-1,Math.ceil((y+r)/PITCH+CY));
  const end=this.ends;
  let best=r*r,sx=0,sy=0,sz=0;
  for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++){
   const k=i+j*N,lo=this.lower[k],hi=this.high[k];
   if(lo===1000)continue;
   const t=hi>lo?clamp((z-lo)/(hi-lo)):0;
   const dx=(i-CX+((1-t)*end[4*k]+t*end[4*k+2])/252)*PITCH-x;
   const dy=(j-CY+((1-t)*end[4*k+1]+t*end[4*k+3])/252)*PITCH-y;
   const dz=lo+t*(hi-lo)-z;
   const d=dx*dx+dy*dy+dz*dz;
   if(d>=r*r)continue;
   best=Math.min(best,d);
   const a=1-d/(r*r),w=a*a*a;
   sx+=w*dx;sy+=w*dy;sz+=w*dz;
  }
  out.set(sx,sy,sz).normalize();
  return Math.sqrt(best);
 }
 // Distance to the occupied height intervals in the specimen frame.
 // No new readback of a model or GPU surface is required for a grasp.
 touches(x:number,y:number,z:number,r:number){
  const x0=Math.max(1,Math.ceil((x-r)/PITCH+CX)),x1=Math.min(N-2,Math.floor((x+r)/PITCH+CX));
  const y0=Math.max(1,Math.ceil((y-r)/PITCH+CY)),y1=Math.min(N-2,Math.floor((y+r)/PITCH+CY));
  for(let j=y0;j<=y1;j++){
   const dy=(j-CY)*PITCH-y,rr=r*r-dy*dy;
   for(let i=x0;i<=x1;i++){
    const k=i+j*N;
    if(this.lower[k]===1000)continue;
    const dx=(i-CX)*PITCH-x,dz=Math.max(this.lower[k]-z,z-this.high[k],0);
    if(dx*dx+dz*dz<=rr)return true;
   }
  }
  return false;
 }
 incident(p:T.Vector3,n:T.Vector3){return this.shade.sampleAt(p,n)}
 private blur(arr:Float32Array){
  const tmp=this.work;
  for(let i=1;i<size-1;i++)tmp[i]=.25*(arr[i-1]+arr[i+1])+.5*arr[i];
  for(let i=N;i<size-N;i++)arr[i]=.25*(tmp[i-N]+tmp[i+N])+.5*tmp[i];
 }
 private fetch(a:Float32Array,k:number,x:number,y:number){
  return (1-y)*((1-x)*a[k]+x*a[k+1])+y*((1-x)*a[k+N]+x*a[k+N+1]);
 }
 // Curled tips can project over a low shell without supporting it. Find
 // the resting height from the palm in that case. A small fragment with
 // clear margins keeps its existing seat. On an open hand, let dangling
 // appendages extend below the pad without lowering the entire glove.
 seat(stand:number,pose:Grip){
  let target=-Infinity,overhang=false;
  for(let i=0;i<size;i++){
   if(this.lower[i]===1000||this.upper[i]===outside)continue;
   if(pose!=="open"&&this.upper[i]>12){overhang=true;continue}
   target=Math.max(target,this.upper[i]-this.lower[i]);
  }
  if(!Number.isFinite(target)||(pose==="nest"&&!overhang))return stand;
  const room=pose==="open"?12:overhang?9.1:5.9;
  return Math.max(stand-room,Math.min(stand,target-1.1));
 }
 resolve(lift:number,pose:Grip="cup"){
  const {position:p,color:c}=this.geometry.attributes;
  const contact=this.geometry.getAttribute("gloveContact");
  const film=contact?.array;
  if(contact){contact.array.fill(0);contact.needsUpdate=true}
  const tight=this.contact,soft=this.broad;
  for(let i=0;i<size;i++){
   const distance=this.lower[i]+lift-this.upper[i];
   const gap=Math.max(0,distance);
   // A finger above the specimen is not a receiving surface.
   const live=distance<30?clamp(1+(distance+2)*.12):0;
   tight[i]=live/(1+.18*gap*gap);
   soft[i]=live/(1+.013*gap*gap);
  }
  this.blur(tight);
  for(let n=0;n<5;n++)this.blur(soft);
  this.shade.update(this.lower,this.high,lift);
  const flex=pose==="cup"?2.7:pose==="open"?1.45:.58;
  const direction=this.shade.direction,xyz=p.array,rgb=c.array;
  for(let i=0;i<p.count;i++){
   const k=this.cells[i],w=this.weight[i];
   if(!w&&!this.shade.sample[i])continue;
   const ao=this.shade.read(i);
   const x=this.subX[i],y=this.subY[i];
   const dip=w?this.fetch(tight,k,x,y)*w:0;
   const shade=w?this.fetch(soft,k,x,y)*w:0;
   const live=ao+shade+dip>0;
   if(!live&&!this.affected[i])continue;
   this.affected[i]=live?1:0;
   const volume=clamp(ao*1.34);
   // Favour the tangent plane right next to the subject, with a softer
   // contribution on the inward-facing sides of the fingers. A wide
   // specimen suspended over empty space must leave the wrist dry.
   if(film)film[i]=Math.round(255*this.moisture*clamp(.56*dip+1.20*shade+1.07*volume));
   const shadow=1-.78*volume/(.26+.74*volume);
   const value=Math.max(.132,(1-.43*dip-.42*shade)*shadow);
   const j=i*3;
   rgb[j]=this.original[j]*value;rgb[j+1]=this.original[j+1]*value;rgb[j+2]=this.original[j+2]*value;
   // Local compression and outward give always start from the rest pose.
   const side=flex*clamp(1.64*(ao-.079));
   const dx=direction[2*i]*side,dy=direction[2*i+1]*side;
   xyz[j]=dx?this.rest[j]+dx:this.rest[j];xyz[j+1]=dy?this.rest[j+1]+dy:this.rest[j+1];
   xyz[j+2]=this.rest[j+2]-.91*dip;
  }
  p.needsUpdate=true;c.needsUpdate=true;
 }
}
