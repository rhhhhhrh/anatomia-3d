import * as T from "three";
import type {CurvedPath,CurveSegment} from "./curvedPath";

const V=T.Vector3,{abs,min,max}=Math;
type Row={s:CurveSegment;a:T.Vector3;b:T.Vector3;da:number;db:number;box:T.Box3};
type Grip={side:-1|1;t:number};

// At unit transverse distance the joint plane adds da (or db) along
// the segment. Include the floor slope too. On either side of a joint
// these vectors agree, even if the two centreline slopes are different.
function row(s:CurveSegment,normal:T.Vector3):Row{
 const da=-s.cell[0].normal.dot(s.side)/s.entryCos,db=s.cell[1].normal.dot(s.side)/s.exitCos;
 function tangent(c:number){
  const m=s.side.clone().addScaledVector(s.along,c);
  return m.addScaledVector(normal,-s.vertical.dot(m));
 }
 return {s,a:tangent(da),b:tangent(db),da,db,box:new T.Box3()};
}

// Unlike the tapered opening, the elastic band has a finite shoulder
// around each tip. Reject overlapping non-neighbouring projected strips,
// including a return alongside the first leg of a U.
function overlaps(a:T.Vector3[],b:T.Vector3[],up:T.Vector3,axis:T.Vector3){
 for(const poly of [a,b])for(let k=0;k<4;k++){
  axis.subVectors(poly[(k+1)%4],poly[k]).cross(up);
  let lo=Infinity,hi=-Infinity,l=Infinity,r=-Infinity;
  for(let j=0;j<4;j++){
   const x=axis.dot(a[j]),y=axis.dot(b[j]);
   lo=min(lo,x);hi=max(hi,x);l=min(l,y);r=max(r,y);
  }
  if(hi<l||r<lo)return false;
 }
 return true;
}

function shoulder(rows:Row[],up:T.Vector3,limit:number){
 let neg=limit,pos=limit;
 // Keep a positive longitudinal span at every transverse coordinate.
 for(const {s,da,db} of rows){
  if(db>da)neg=min(neg,.7*s.length/(db-da));
  if(db<da)pos=min(pos,.7*s.length/(da-db));
 }
 const boxes=rows.map(()=>[new V(),new V(),new V(),new V()]),axis=new V();
 function safe(left:number,right:number){
  for(let i=0;i<rows.length;i++){
   const {a,b,s}=rows[i],p=boxes[i];
   p[0].copy(s.a).addScaledVector(a,-left);p[1].copy(s.b).addScaledVector(b,-left);
   p[2].copy(s.b).addScaledVector(b,right);p[3].copy(s.a).addScaledVector(a,right);
   for(let j=0;j<i-1;j++)if(overlaps(p,boxes[j],up,axis))return false;
  }
  return true;
 }
 function fit(a:number,b:number){
  if(safe(a,b))return 1;
  let lo=0,hi=1;
  for(let k=0;k<20;k++){
   const mid=(lo+hi)/2;
   if(safe(mid*a,mid*b))lo=mid;else hi=mid;
  }
  return .98*lo;
 }
 // A tight interior bend should not suppress the outside shoulder.
 if(!safe(neg,pos)){
  neg*=fit(neg,0);pos*=fit(0,pos);
  const f=fit(neg,pos);neg*=f;pos*=f;
 }
 return {neg,pos};
}

export function strokeBand(path:CurvedPath,radius:number){
 const rows=path.segments.map(s=>row(s,path.normal));
 const {pos,neg}=shoulder(rows,path.normal,radius);
 return {rows,radius:min(pos,neg)};
}

/** A ruled chart on the undeformed stroke. The across and up vectors
 * both lie in the local constant-arc plane: opening cannot shift a mark
 * around a bend or pull one side of a mitre away from its neighbour. */
export class CurveBand{
 private readonly rows:Row[];
 private readonly neg:number;
 private readonly pos:number;
 readonly radius:number;
 readonly bounds=new T.Box3();
 private readonly m=new V();
 private readonly dm=new V();
 private readonly g=new V();
 private readonly dv=new V();
 private readonly dt=new V();
 private readonly dz=new V();
 private readonly scratch=new V();
 private readonly tmp=new V();
 private readonly septum=new V(.253,-.113,.121);
 private readonly stria=new V(.421,.176,-.12);
 constructor(readonly path:CurvedPath,radius:number,private lift:number,private flank:boolean){
  this.rows=path.segments.map(s=>row(s,path.normal));
  const {neg,pos}=shoulder(this.rows,path.normal,radius);
  this.neg=neg;this.pos=pos;this.radius=max(neg,pos,Number.EPSILON);
  for(const {a,b,s,box} of this.rows){
   for(const v of [-neg,pos])for(const h of [-path.depth,1.6*path.depth]){
    box.expandByPoint(this.tmp.copy(s.a).addScaledVector(a,v).addScaledVector(path.normal,h));
    box.expandByPoint(this.tmp.copy(s.b).addScaledVector(b,v).addScaledVector(path.normal,h));
   }
   this.bounds.union(box);
  }
 }
 local(p:T.Vector3,q:T.Vector3){
  for(const {s,box} of this.rows){
   if(!box.containsPoint(p))continue;
   const a=s.cell[0].distanceToPoint(p)/s.entryCos,b=s.cell[1].distanceToPoint(p)/s.exitCos;
   if(a<0||b<0)continue;
   const d=this.tmp.subVectors(p,s.a),v=d.dot(s.side);
   if(v< -this.neg||v>this.pos)continue;
   return q.set(v/this.radius,2*(s.start+s.length*a/(a+b))/this.path.length-1,1+d.dot(s.vertical)/this.path.depth);
  }
  return q.set(2,2,-1);
 }
 private row(t:number){
  const arc=(t+1)*this.path.length*.5;
  for(const r of this.rows)if(arc<=r.s.start+r.s.length)return r;
  return this.rows[this.rows.length-1];
 }
 across(t:number){
  const {a,b,s}=this.row(t),u=((t+1)*this.path.length*.5-s.start)/s.length;
  return a.clone().lerp(b,u).projectOnPlane(this.path.normal).normalize();
 }
 travel(side:number){
  return min(this.lift,.265*(side<0?this.neg:this.pos));
 }
 // An edge can cross several legs, or miss the entire band even when
 // the endpoints' nearest arc lengths are very different. Score in each
 // candidate chart instead of averaging discontinuous local coordinates.
 edge(p:T.Vector3,q:T.Vector3){
  let score=0;
  const {half,depth,length}=this.path,d=this.scratch.subVectors(q,p);
  const x0=min(p.x,q.x),x1=max(p.x,q.x),y0=min(p.y,q.y),y1=max(p.y,q.y),z0=min(p.z,q.z),z1=max(p.z,q.z);
  for(const {s,da,db,box} of this.rows){
   if(x1<box.min.x||x0>box.max.x||y1<box.min.y||y0>box.max.y||z1<box.min.z||z0>box.max.z)continue;
   const [enter,exit]=s.cell;
   if(enter.distanceToPoint(p)<0&&enter.distanceToPoint(q)<0||exit.distanceToPoint(p)<0&&exit.distanceToPoint(q)<0)continue;
   const v=this.tmp.subVectors(p,s.a),x=v.dot(s.side),dx=d.dot(s.side),y=x+dx;
   if(min(x,y)>=this.pos||max(x,y)<=-this.neg)continue;
   const h=v.dot(s.vertical)/depth,dz=d.dot(s.vertical)/depth;
   if(max(h,h+dz)<=-1||min(h,h+dz)>=1.6)continue;
   const r=min(max(x,y)>0?this.pos:Infinity,min(x,y)<0?this.neg:Infinity);
   const scale=min(x,y)<.54*half&&max(x,y)>-.54*half?max(9/r,min(64/r,2.8/(.54*half))):9/r;
   const dt=abs(d.dot(s.along))+max(abs(da),abs(db))*abs(dx);
   score=max(score,(scale*dx)**2+(28*dt/length)**2+(8*dz)**2);
  }
  return score;
 }
 sample(x:number,t:number,z:number,grip:Grip|undefined,offset:T.Vector3,linear:T.Vector3,quadratic:T.Vector3,n?:T.Vector3){
  const {half,normal:up,depth,length}=this.path;
  const v=x*this.radius,r=v<0?this.neg:this.pos;
  if(abs(v)>=r)return false;
  const {s,a,b,da,db}=this.row(t),rate=length/(2*s.length),u=((t+1)*length*.5-s.start)/s.length;
  const m=this.m.copy(a).lerp(b,u),dm=this.dm.subVectors(b,a).multiplyScalar(rate);
  const inv=1/m.length();
  m.multiplyScalar(inv);
  dm.addScaledVector(m,-dm.dot(m)).multiplyScalar(inv);
  const sign=v<0?-1:1,weight=grip&&grip.side!==sign?.24:1;
  const distance=t-(grip?.t??t),hold=1/(1+1.84*distance*distance);
  const d=1-t*t,f=1-(v/r)**2,w=z<1?z:min(1,(2.6-z)*.8);
  const gate=w*w*(3-2*w),k=min(1,abs(v)/(.54*half)),smooth=k*k*(3-2*k);
  let phase=1,phaseRate=0;
  if(this.flank){
   const p=this.tmp.copy(s.a).lerp(s.b,u),a0=p.dot(this.septum),b0=p.dot(this.stria);
   const dir=this.scratch.subVectors(s.b,s.a).multiplyScalar(rate),strain=min(1,4.5/this.lift);
   phase+=strain*(.042*Math.sin(a0)+.026*Math.cos(b0));
   phaseRate=strain*(.042*Math.cos(a0)*dir.dot(this.septum)-.026*Math.sin(b0)*dir.dot(this.stria));
  }
  // The lateral taper has |slope| <= 1.54/r. Its scale and the vertical
  // gate leave a positive chart Jacobian even at full travel. Both sides
  // share the centre rise and have zero transverse derivative at v=0.
  const pull=weight*this.travel(sign),side=sign*pull*smooth;
  const rise=.17*min(this.travel(-1),this.travel(1));
  const base=d*d*phase*hold,amount=base*f*f*gate;
  offset.copy(m).multiplyScalar(side).addScaledVector(up,rise);
  if(!n){offset.multiplyScalar(amount);return true}
  const dv=this.dv.copy(offset).multiplyScalar(-4*v*f*base*gate/(r*r))
   .addScaledVector(m,pull*6*k*(1-k)/(.54*half)*amount);
  const slope=hold*(-4*t*d*phase+d*d*(phaseRate-3.68*distance*hold*phase));
  const dt=this.dt.copy(offset).multiplyScalar(slope*f*f*gate).addScaledVector(dm,side*amount);
  const dz=this.dz.copy(offset).multiplyScalar(base*f*f*6*w*(1-w)*(z<1?1:-.8)/depth);
  offset.multiplyScalar(amount);
  // Gradients of physical transverse distance, normalised arc, and
  // physical height. The cofactor of I + alpha * D is quadratic in alpha.
  const gv=s.side,gh=s.vertical,span=s.length+v*(db-da);
  const gt=this.g.copy(s.along).addScaledVector(gv,-(da+(db-da)*u)).multiplyScalar(1/(rate*span));
  linear.copy(n).multiplyScalar(dv.dot(gv)+dt.dot(gt)+dz.dot(gh))
   .addScaledVector(gv,-dv.dot(n)).addScaledVector(gt,-dt.dot(n)).addScaledVector(gh,-dz.dot(n));
  const h=this.tmp;
  quadratic.crossVectors(dv,dt).multiplyScalar(h.crossVectors(gv,gt).dot(n))
   .addScaledVector(this.scratch.crossVectors(dt,dz),h.crossVectors(gt,gh).dot(n))
   .addScaledVector(this.scratch.crossVectors(dz,dv),h.crossVectors(gh,gv).dot(n));
  return true;
 }
}
