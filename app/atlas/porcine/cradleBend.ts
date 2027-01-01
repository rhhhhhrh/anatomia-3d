import * as T from "three";
import type {Joint} from "./Envelope";
import type {SupportMap} from "./palmSupport";

const V=T.Vector3,Q=T.Quaternion;
const clamp=(t:number)=>Math.max(0,Math.min(1,t));
const smooth=(t:number)=>{const s=clamp(t);return s*s*(3-2*s)};
// Thumb, index, middle. The closed locations are stops in glove units,
// not absolute targets: an encountered surface arrests motion earlier.
const stops=[new V(-13.5,-7,11.8),new V(-11,13.5,10.5),new V(7,13.7,10.2)];

class Bend{
 readonly base:T.Vector3;
 readonly hinge:T.Vector3;
 private reach:T.Vector3;
 private from:T.Vector3;
 private to:T.Vector3;
 private rootSpan:number;
 private tipSpan:number;
 readonly near=new Q();
 readonly far=new Q();
 readonly pivot=new V();
 private axis=new V();
 private pole=new V();
 private end=new V();
 private dir=new V();
 private v=new V();
 private a=new V();
 private b=new V();
 private radius:number;
 private pad=new Float32Array(0);
 private probes:{point:T.Vector3;radius:number}[]=[];
 constructor(j:Joint[],private stop:T.Vector3,padRadius:number,private finger=-1){
  this.base=new V().fromArray(j[1]);
  this.hinge=new V().fromArray(j[3]);
  this.reach=new V().fromArray(j[6]);
  this.radius=j[6][3];
  this.from=this.hinge.clone().sub(this.base);
  this.to=this.reach.clone().sub(this.hinge);
  this.rootSpan=this.from.length();this.tipSpan=this.to.length();
  this.from.normalize();this.to.normalize();
  for(let k=finger<0?4:3;k<=6;k++){
   const point=new V().fromArray(j[k]),radius=j[k][3];
   // The distal pad is tapered. Its effective radius is shorter than
   // the widest span of the knuckle (see the envelope's last stroke).
   const pad=k===6?padRadius:1;
   this.probes.push({point,radius:radius*pad});
   if(k>4)this.probes.push({
    point:new V().fromArray(j[k-1]).lerp(point,.5),radius:(j[k-1][3]+radius*pad)/2
   });
  }
 }
 // Two rigid links with a freely rotating intermediate joint. Resolve
 // the bend in the half-plane nearest the rest knuckle, never a mirrored
 // solution. This keeps both link lengths and the base of the digit.
 pose(amount:number){
  const {base,axis,from,rootSpan:r,tipSpan:l,pivot,pole,end,dir}=this;
  if(this.finger>=0){
   // A broad load may push a curved finger outward, unlike a small
   // sample inside the empty pinch. Flex around the two actual joints.
   const thumb=this.finger===0;
   if(thumb)axis.set(0,1,0);else axis.set(1,0,0);
   this.near.setFromAxisAngle(axis,amount*(amount>0?.137:.399));
   this.far.setFromAxisAngle(axis,amount*(amount>0?(thumb?.835:.91):.785));
   this.pivot.subVectors(this.hinge,base).applyQuaternion(this.near).add(base);
   return;
  }
  end.lerpVectors(this.reach,this.stop,amount);
  axis.subVectors(end,base);const d=axis.length();axis.normalize();
  const x=(r*r+d*d-l*l)/(2*d);
  pole.copy(from).addScaledVector(axis,-axis.dot(from)).normalize();
  pivot.copy(base).addScaledVector(axis,x).addScaledVector(pole,Math.sqrt(Math.max(0,r*r-x*x)));
  this.near.setFromUnitVectors(from,dir.subVectors(pivot,base).normalize());
  this.far.setFromUnitVectors(this.to,dir.subVectors(end,pivot).normalize());
 }
 private clear(map:SupportMap,lift:number,fraction:number){
  this.pose(fraction);
  for(const {point,radius} of this.probes){
   const p=this.v.subVectors(point,this.hinge).applyQuaternion(this.far).add(this.pivot);
   if(map.touches(p.x,p.y,p.z-lift,radius))return false;
  }
  return true;
 }
 fit(map:SupportMap,lift:number,limit:number){
  let lo=0;
  if(this.finger>=0&&!this.clear(map,lift,0)){
   // Uncurl to free the moving wall. Refine the first clearance
   // instead of jumping across another bone as a thin slice rolls.
   let hi=0;
   for(let i=1;i<=10;i++){
    lo=-i*.1;
    if(this.clear(map,lift,lo)){
     for(let j=0;j<6;j++){
      const mid=(hi+lo)*.5;
      if(this.clear(map,lift,mid))lo=mid;else hi=mid;
     }
     break;
    }
    hi=lo;
   }
   this.pose(lo);return lo;
  }
  // Walk before refining. A side of the specimen can intersect only
  // part of the swept arc, even if the fully flexed tip clears it.
  for(let i=1;i<=8;i++){
   let hi=i*limit/8;
   if(this.clear(map,lift,hi)){lo=hi;continue}
   for(let j=0;j<6;j++){
    const m=(lo+hi)*.5;
    if(this.clear(map,lift,m))lo=m;else hi=m;
   }
   break;
  }
  this.pose(lo);
  return lo;
 }
 warp(p:T.Vector3,n:T.Vector3,influence:number,blend:number){
  const {a,b,near,far,pivot,hinge}=this;
  a.subVectors(p,hinge);b.copy(a);
  p.lerp(a.applyQuaternion(near).lerp(b.applyQuaternion(far),blend).add(pivot),influence);
  a.copy(n).applyQuaternion(near);b.copy(n).applyQuaternion(far);
  n.lerp(a.lerp(b,blend),influence).normalize();
 }
 bindPad(g:T.BufferGeometry,lookup:Float32Array,digit:number){
  const points:number[]=[],p=g.attributes.gloveRest;
  for(let j=0;j<lookup.length;j+=6){
   if(lookup[j+1]!==digit)continue;
   const i=lookup[j],distance=this.v.fromBufferAttribute(p,i).distanceTo(this.reach);
   const w=lookup[j+2]*smooth((2.36-distance/this.radius)/1.18);
   if(w>.001)points.push(i,w);
  }
  this.pad=Float32Array.from(points);
 }
 // The spherical probes stop the bones. The displayed pad can still be
 // a little short: it is tapered and the palm may already have yielded.
 // Measure the real projected skin after both warps and let only the
 // distal cushion settle. Never close a free finger across an aperture.
 settle(g:T.BufferGeometry,map:SupportMap,lift:number){
  const {pad,radius:r,dir,reach,hinge,far,pivot,end,v}=this;
  end.subVectors(reach,hinge).applyQuaternion(far).add(pivot);
  const nearest=map.bearing(end.x,end.y,end.z-lift,r+2.35,dir);
  const contact=smooth((r+2.35-nearest)/2.22)*smooth((nearest/r-.41)*3);
  if(!contact||!dir.lengthSq())return;
  const {position:p,normal:n}=g.attributes;
  let extent=-Infinity;
  for(let j=0;j<pad.length;j+=2){
   if(pad[j+1]<.84)continue;
   extent=Math.max(extent,v.fromBufferAttribute(p,pad[j]).sub(end).dot(dir));
  }
  if(!Number.isFinite(extent))return;
  const gap=nearest-extent;
  const limit=this.finger<0?1.35:3.25;
  // A grazing pad sees the silhouette between two sampled heights.
  // Keep up to half a column of clearance there. On a face the measured
  // upper/lower samples are themselves the support.
  const margin=.298+.581*(1-smooth((Math.abs(dir.z)-.035)/.265));
  const travel=Math.max(-.81,Math.min(limit,gap-margin));
  const load=contact*smooth((limit+1.9-gap)/1.65);
  if(!load)return;
  const plane=extent+end.dot(dir);
  for(let j=0;j<pad.length;j+=2){
   const i=pad[j],w=load*pad[j+1];
   v.fromBufferAttribute(p,i);
   const d=plane-v.dot(dir);
   const centre=smooth(1-d/2.3);
   v.addScaledVector(dir,w*(travel+.17*(1-centre)*smooth(1-d/5.2)));
   p.setXYZ(i,v.x,v.y,v.z);
   if(centre>0){
    v.fromBufferAttribute(n,i);
    v.lerp(dir,.38*centre*w*smooth(v.dot(dir))).normalize();
    n.setXYZ(i,v.x,v.y,v.z);
   }
  }
 }
}

// Bind each moving fingertip to its nearest articulated chain.
// Only blend at the knuckle and the wrist. Two facing sides of adjacent
// digits are distinct surfaces even if a point lies on their bisector.
function bind(geometry:T.BufferGeometry,axes:Joint[][],cup:boolean){
 const data:number[]=[];
 const p=geometry.attributes.position;
 const seg=axes.map(j=>j.slice(1).map((end,i)=>{
  const a=new V().fromArray(j[i]),d=new V().fromArray(end).sub(a);
  return {a,d,length:1/d.lengthSq(),r:j[i][3],s:end[3]-j[i][3]};
 }));
 const frames=axes.slice(0,cup?5:3).map(j=>{
  const a=new V().fromArray(j[1]),b=new V().fromArray(j[3]),c=new V().fromArray(j[6]);
  const proximal=b.clone().sub(a).normalize(),distal=c.clone().sub(b).normalize();
  return {a,b,proximal,centre:distal.add(proximal).normalize()};
 });
 const x=new V(),delta=new V();
 for(let i=0;i<p.count;i++){
  x.fromBufferAttribute(p,i);
  if(x.z< -15||!cup&&x.x>9)continue;
  let first=Infinity,digit=-1,u=0;
  for(let k=0;k<seg.length;k++){
   const bone=seg[k];
   let d=Infinity,t=0;
   for(let j=0;j<bone.length;j++){
    const a=bone[j];
    delta.subVectors(x,a.a);
    const f=clamp(delta.dot(a.d)*a.length);
    const score=delta.addScaledVector(a.d,-f).length()-(a.r+f*a.s);
    if(score<d){d=score;t=j+f}
   }
   if(d<first){first=d;digit=k;u=t}
  }
  if(first>6||digit<0||!cup&&digit>=3)continue;
  if(cup){
   const {a,b,proximal,centre}=frames[digit];
   const t=delta.subVectors(x,a).dot(proximal);
   const angle=delta.subVectors(x,b).dot(centre);
   const blend=smooth(.47+angle/26)*smooth((u-1.68)/1.64);
   const web=smooth((x.z+9)/25);
   const w=smooth((6-first)/4)*web*Math.max(smooth((t+4)/23),smooth((u-2)/1.5));
   if(w>.0001)data.push(i,digit,w,blend,digit,0);
   continue;
  }
  const reach=smooth((x.y-18)/15);
  const low=digit===0?15*smooth((-x.x-26)/14)-4:17*reach-2;
  const {a,b,proximal,centre}=frames[digit];
  const t=delta.subVectors(x,a).dot(proximal);
  const angle=delta.subVectors(x,b).dot(centre);
  const blend=Math.max(smooth((u-3.1)/2.25),smooth(.5+angle/24));
  const web=digit===2?Math.max(smooth((x.z-9)/20),
   smooth((4.4-x.x+Math.max(0,x.z-2)*.20+Math.max(0,x.y-38)*.319)/11.6)):1;
  const w=web*smooth((6-first)/4)*smooth((x.z+low)/(low+12))*Math.max(smooth((t+8)/28),smooth((u-3.45)/1.25));
  if(w<=.0001)continue;
  // The web between adjacent fingers shares part of each motion.
  let opposite=digit,weight=0;
  if(digit===1||digit===2){
   const d=smooth((x.x+24)/12);
   opposite=3-digit;weight=(digit===1?d:1-d)*smooth((32-x.z)/12);
  }
  data.push(i,digit,w,blend,opposite,weight);
 }
 return Float32Array.from(data);
}

export class CradleBend{
 private weights:Float32Array;
 private links:Bend[];
 private originalNormals:Float32Array;
 private originalColors:Float32Array;
 private xyz=new V();
 private normal=new V();
 private alternate=new V();
 private alternateNormal=new V();
 private amounts=[0,0,0];
 constructor(private geometry:T.BufferGeometry,axes:Joint[][],private cup=false){
  this.links=cup?axes.map((j,i)=>new Bend(j,new V(),.95,i)):
   stops.map((s,i)=>new Bend(axes[i],s,[.986,.87,.905][i]));
  this.weights=bind(geometry,axes,cup);
  this.links.forEach((link,i)=>link.bindPad(geometry,this.weights,i));
  const a=geometry.attributes;
  this.originalNormals=Float32Array.from(a.normal.array);this.originalColors=Float32Array.from(a.color.array);
 }
 restore(){
  const {gloveRest,position,normal,color}=this.geometry.attributes,lookup=this.weights;
  const p=position.array,n=normal.array,c=color.array,r=gloveRest.array;
  for(let j=0;j<lookup.length;j+=6){
   const start=lookup[j]*3;
   for(let k=start;k<start+3;k++){
    p[k]=r[k];n[k]=this.originalNormals[k];c[k]=this.originalColors[k];
   }
  }
 }
 apply(map:SupportMap,lift:number){
  const {position,normal,color,gloveContact}=this.geometry.attributes;
  const {weights:w,xyz:p,normal:n,links,amounts}=this;
  normal.needsUpdate=true;
  if(!map.loaded)return;
  // The index cannot close through a stationary thumb. The remaining
  // fingers retain their natural clearance when a cut opens at one side.
  if(this.cup){
   // Pads curl into contact, but stay half-open over a thin wall or
   // empty aperture. Keep the thumb opposed to support an exposed rim.
   const limits=[.82,.41,.44,.49,.47];
   for(let i=0;i<links.length;i++)amounts[i]=links[i].fit(map,lift,limits[i]);
  }else{
   amounts[0]=links[0].fit(map,lift,1);
   amounts[1]=links[1].fit(map,lift,Math.min(1,.615+amounts[0]*.78));
   amounts[2]=links[2].fit(map,lift,1);
  }
  for(let j=0;j<w.length;j+=6){
   const i=w[j],k=w[j+1],t=w[j+2];
   const second=w[j+4],across=w[j+5];
   if(!amounts[k]&&!(amounts[second]&&across))continue;
   p.fromBufferAttribute(position,i);n.fromBufferAttribute(normal,i);
   if(across){
    this.alternate.copy(p);this.alternateNormal.copy(n);
    links[second].warp(this.alternate,this.alternateNormal,t,w[j+3]);
   }
   links[k].warp(p,n,t,w[j+3]);
   if(across){p.lerp(this.alternate,across);n.lerp(this.alternateNormal,across).normalize()}
   position.setXYZ(i,p.x,p.y,p.z);normal.setXYZ(i,n.x,n.y,n.z);
  }
  for(const link of links)link.settle(this.geometry,map,lift);
  for(let j=0;j<w.length;j+=6){
   const i=w[j],k=w[j+1],t=w[j+2];
   if(!amounts[k]&&!(amounts[w[j+4]]&&w[j+5]))continue;
   p.fromBufferAttribute(position,i);n.fromBufferAttribute(normal,i);
   const a=clamp(1.34*map.incident(p,n)),shade=1-.78*a/(.26+.74*a);
   const alpha=t*clamp(Math.abs(amounts[k])*6);
   // The pad is no longer at its precomputed position. Reuse its new
   // incidence so a moving digit doesn't leave a ring in empty space.
   if(gloveContact){
    const f=gloveContact.array;
    f[i]=Math.round(f[i]+alpha*(255*map.moisture*clamp(a*1.16)-f[i]));
   }
   for(let q=i*3;q<i*3+3;q++)color.array[q]+=alpha*(this.originalColors[q]*shade-color.array[q]);
  }
 }
}
