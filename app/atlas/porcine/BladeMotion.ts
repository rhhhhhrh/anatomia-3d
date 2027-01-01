import * as T from "three";
import type {Opening} from "./incision";
import type {CurvedPath} from "./curvedPath";
import {BendTrace} from "./bendTrace";

const {min,abs,sqrt}=Math;
type Attribute=T.BufferAttribute|T.InterleavedBufferAttribute;

/** Two sides of a moving seam. Coordinates are normalized by stroke
 * length, shoulder radius and support depth, respectively. At the centre
 * y takes a different one-sided limit for each copy of a split vertex. */
export class BladeMotion{
 readonly radius:number;
 readonly reach:number;
 readonly half:number;
 readonly bend?:BendTrace;
 constructor(readonly slit:Omit<Opening,"cell">,readonly bow:number,radius:number,reach:number,available:number,path?:CurvedPath){
  const width=Math.max(radius,2.12*slit.half);
  this.reach=min(Math.max(reach,slit.depth*1.63),available*.67);
  // Taper off before a very thin shell's back surface. This preview
  // neither measures pressure nor decides how much volume is removed.
  this.bend=path?new BendTrace(path,width,this.reach):undefined;
  this.radius=this.bend?.radius??width;
  this.half=min(slit.half*.92,.76*this.reach,.46*this.radius);
 }
 apply(x:number,y:number,z:number,i:number,p:Attribute,n:Attribute,back=false){
  const {direction:a,side:b,normal:c}=this.bend?.frame(x)??this.slit;
  const length=this.slit.length;
  const u=x*2-1,m=sqrt(u*u+.004);
  const cap=min(1,(1-abs(u))*2.85);
  const tips=cap*cap*(3-2*cap),arc=1-.33*m;
  const fade=(1-z*z),f2=fade*fade;
  // The return face is reached only after the modelled stroke depth
  // crosses it. Feather the last quarter to avoid opening it on a touch.
  const h=back?(Math.max(0,this.bow)-this.bow*(1-u*u)-z*this.reach)/this.slit.depth:0;
  if(h>=1)return;
  const q=min(1,4*(1-h)),taper=1-.71*Math.max(0,h);
  const gate=q*q*(3-2*q)*taper;
  const envelope=tips*arc*fade*f2*gate;
  const w=1-y*y,w2=w*w;
  const side=y<0?-1:1;
  const part=side*this.half*w2;
  const rim=this.half*w2*w*(.113+1.37*y*y);
  const spread=part*envelope,raise=rim*envelope;
  p.setXYZ(i,p.getX(i)+b.x*spread+c.x*raise,p.getY(i)+b.y*spread+c.y*raise,p.getZ(i)+b.z*spread+c.z*raise);

  // Transform the existing smooth normal by the cofactor of the local
  // displacement. The derivative includes the arched line of contact.
  const du=-.66*u/m*tips-34.2*Math.sign(u)*cap*(1-cap)*arc;
  const dzBase=-6*z*f2*tips*arc*gate/this.reach;
  const gZ=24*q*(1-q)*taper+(h>0?.71*q*q*(3-2*q):0);
  const dz=dzBase+gZ*tips*arc*fade*f2/this.slit.depth;
  const dx=(du*fade*f2*gate+dzBase*4*this.bow*u)/length;
  const sy=1-4*side*this.half*y*w*envelope/this.radius,sz=part*dz;
  const hy=this.half*envelope*y*w2*(2.062-10.96*y*y)/this.radius,hz=1+rim*dz;
  const nx=n.getX(i),ny=n.getY(i),nz=n.getZ(i);
  const X=nx*a.x+ny*a.y+nz*a.z,Y=nx*b.x+ny*b.y+nz*b.z,Z=nx*c.x+ny*c.y+nz*c.z;
  const Y1=hz*Y-hy*Z,Z1=sy*Z-sz*Y;
  const X1=(sy*hz-hy*sz)*X-dx*(part*Y1+rim*Z1);
  const inv=1/(sqrt(X1*X1+Y1*Y1+Z1*Z1)||1);
  n.setXYZ(i,(X1*a.x+Y1*b.x+Z1*c.x)*inv,(X1*a.y+Y1*b.y+Z1*c.y)*inv,(X1*a.z+Y1*b.z+Z1*c.z)*inv);
 }
}
