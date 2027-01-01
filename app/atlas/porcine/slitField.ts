import * as T from "three";
import type {IncisionFrame} from "./cutEdge";
import {CurveBand} from "./curveBand";

const V=T.Vector3;
const {abs,min,sin,cos}=Math;
const {clamp}=T.MathUtils;

// Two oblique families in rest coordinates. Treat each transverse row as
// one sheet so the scale bed, wall and lip cannot slide through each other.
function myotomes({center,along,across,reach}:IncisionFrame,lift:number){
 const septum=new V(.253,-.113,.121),stria=new V(.421,.176,-.12);
 return {
  a:center.dot(septum),b:center.dot(stria),
  da:reach*along.dot(septum),db:reach*along.dot(stria),
  bias:across.dot(new V(.29,.88,.37)),
  // Limit shear on very long openings.
  strain:min(1,4.5/lift),
 };
}

/** Reversible opening in the specimen's native frame. q.x is across
 * the opening, q.y runs from tip to tip, q.z starts at its floor.
 * The margins, clipped faces and their lining share one map. */
export class SlitField{
 readonly bend?:CurveBand;
 readonly radius:number;
 readonly lift:number;
 private readonly phase:number;
 private readonly bands?:ReturnType<typeof myotomes>;
 private readonly signWidth:number;
 private readonly l=new V();
 private readonly v=new V();
 private readonly slope=new V();
 private readonly tilt=new V();
 private readonly tmp=new V();
 private readonly spin=new V();
 readonly offset=new V();
 readonly linear=new V();
 readonly quadratic=new V();
 constructor(readonly frame:IncisionFrame,private grip?:{side:-1|1;t:number},flank=false){
  const {reach,half,depth,center}=frame;
  this.radius=.635*reach;
  this.signWidth=.54*half;
  // Limit the displacement at thin floors and blend back to intact
  // tissue over a broad shoulder. The intact underside is stationary.
  this.lift=min(reach*.158,depth*.81,half*3.75,reach*.232-half*.52);
  if(frame.curve){
   this.bend=new CurveBand(frame.curve,this.radius,this.lift,flank);
   this.radius=this.bend.radius;
  }
  if(flank)this.bands=myotomes(frame,this.lift);
  this.phase=(center.x*.11+center.y*.073+center.z*.037)/reach;
  this.spin.crossVectors(frame.across,frame.up);
 }
 local(p:T.Vector3,q:T.Vector3){
  if(this.bend)return this.bend.local(p,q);
  const {center,across,along,up,depth,reach}=this.frame;
  const d=this.tmp.subVectors(p,center);
  return q.set(d.dot(across)/this.radius,d.dot(along)/reach,d.dot(up)/depth);
 }
 // A cubic shoulder, zero value AND derivative at the three limits.
 // Both sides share the same taper and a little lateral drift. Unlike
 // scaling a cutout, this also lifts the nearby intact scales and skin.
 sample(x:number,t:number,z:number,n?:T.Vector3){
  if(abs(x)>=1||abs(t)>=1||z<=0||z>=2.6)return false;
  if(this.bend)return this.bend.sample(x,t,z,this.grip,this.offset,this.linear,this.quadratic,n);
  const {across,along,up,depth,reach}=this.frame;
  const a=1-x*x,b=1-t*t,s=clamp(x*this.radius/this.signWidth,-1,1);
  const sign=.5*s*(3-s*s);
  const w=z<1?z:min(1,(2.6-z)/1.25);
  const gate=w*w*(3-2*w);
  const f=t*7.6+this.phase,r=t*13.7-this.phase;
  const bands=this.bands;
  const u0=bands?bands.a+t*bands.da:0,u1=bands?bands.b+t*bands.db:0;
  const wave=bands?bands.strain*(.64*sin(u0)+.36*cos(u1)):0;
  const shape=.927+.049*sin(f)+.024*cos(r)+.071*wave;
  const dist=this.grip?t-this.grip.t:0;
  const local=1/(1+1.84*dist*dist);
  const stretch=shape*local;
  const drift=.058*sin(r*.6)+.021*sin(f*2.2)+(bands ? .084*bands.strain*bands.bias*sin(u1):0);
  const weight=this.grip?.625:1;
  const yaw=weight*sign+(1-weight)*(this.grip?.side??0)+drift;
  const rise=.203+.033*cos(f*1.27)+.019*sin(r)+(bands ? .076*bands.strain*cos(u0):0);
  const common=this.lift*a*a*b*b;
  const give=common*gate*stretch;
  this.offset.copy(across).multiplyScalar(yaw*give).addScaledVector(up,rise*give);
  if(!n)return true;
  const dx=-4*x*a*b*b*gate*stretch*this.lift/this.radius;
  const waveRate=bands?bands.strain*(.64*cos(u0)*bands.da-.36*sin(u1)*bands.db):0;
  const rate=(.049*7.6*cos(f)-.024*13.7*sin(r)+.071*waveRate-3.68*dist*stretch)*local;
  const dt=this.lift*a*a*gate*(-4*t*b*stretch+b*b*rate)/reach;
  const dz=common*stretch*6*w*(1-w)*(z<1?1:-.8)/depth;
  const dSign=weight*1.5*(1-s*s)/this.signWidth;
  const dDrift=(.058*13.7*.6*cos(r*.6)+ .021*7.6*2.2*cos(f*2.2)
    +(bands ? .084*bands.strain*bands.bias*cos(u1)*bands.db:0))/reach;
  const dRise=(-.033*7.6*1.27*sin(f*1.27)+.019*13.7*cos(r)
    -(bands ? .076*bands.strain*sin(u0)*bands.da:0))/reach;
  const g=this.slope.copy(across).multiplyScalar(dx).addScaledVector(along,dt).addScaledVector(up,dz);
  const u=this.l.copy(g).multiplyScalar(yaw).addScaledVector(across,dSign*give).addScaledVector(along,dDrift*give);
  const v=this.v.copy(g).multiplyScalar(rise).addScaledVector(along,dRise*give);
  // Cofactor of I + amount*(across ⊗ u + up ⊗ v). Its quadratic
  // form lets a moving margin carry the native smooth normals without
  // welding material seams, rebuilding meshes or sampling a height map.
  this.linear.copy(n).multiplyScalar(u.dot(across)+v.dot(up)).addScaledVector(u,-n.dot(across)).addScaledVector(v,-n.dot(up));
  this.quadratic.copy(this.spin).multiplyScalar(this.tmp.crossVectors(u,v).dot(n));
  return true;
 }
 point(at:T.Vector3,amount:number){
  const q=this.local(at,this.tilt);
  return this.sample(q.x,q.y,q.z)?at.clone().addScaledVector(this.offset,clamp(amount,0,1)):at;
 }
}
