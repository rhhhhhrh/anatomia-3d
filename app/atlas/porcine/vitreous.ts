import * as T from "three";
import {polar,ry,rz,sheet,smooth,type P} from "./eyeGeometry";
import {discX,discY} from "./opticNerve";

const {sin,cos,PI,hypot,sqrt}=Math;
const meridians=112,bands=54;

// Same specimen units and two joined ellipsoids for the actual lens,
// the shallow fossa opposite it, and the sectioning surface.
export const equator=.435;
const radius=.433,squash=.977,back=.292,front=.261;
export function lensProfile(a:number,t:number):P{
 const b=(t-.5)*(PI-.0001);
 return polar(a,radius*cos(b),sin(b)*(b>0?front:back),squash);
}

function vitreousSurface(a:number,t:number):P{
 const b=(t-.5)*(PI-.0001),h=sin(b),w=cos(b);
 const wave=.46*sin(5*a+3*h)+.33*cos(7*a-2*h)+.17*sin(12*a+7*h);
 // Leave room for the attached retinal branches, including their
 // elevated origins on the disc. Do not move or flatten the retina.
 const d=hypot(.893*w*cos(a)-discX,.893*ry*w*sin(a)-discY);
 const disc=smooth((-h-.51)/.27)*smooth((.225-d)/.104);
 const extent=.893-.026*disc+.0026*w*w*wave;
 const x=extent*w*cos(a),y=extent*w*ry*sin(a);
 if(h<=0)return [x,y,extent*h*rz+.002*w*w*wave];
 // Use distance to the posterior surface of this lens, not the
 // bounding sphere. Blend the slope out before reaching the zonule.
 const r2=(x*x+(y/squash)**2)/(radius*radius);
 const seat=equator-back*sqrt(Math.max(.005,1-r2))-.008;
 const shoulder=h*(.46-.106*h*h)+.007*w*w*wave*smooth(h*4);
 const blend=Math.max(0,.057-Math.abs(seat-shoulder));
 const z=Math.min(shoulder,seat)-blend*blend/(4*.057);
 return [x,y,z+.002*wave*w*w*(1-smooth(h*5))];
}

// A broad, supported patch at the bottom of the glass dish, a softly
// rounded free edge and a less regular top. Keep ring correspondence
// with the intact sheet for animated transfer and the moving label.
function pooled(a:number,t:number):P{
 const b=(t-.5)*(PI-.0001),h=sin(b),w=cos(b);
 const wave=sin(a*5+h*3)*.46+cos(7*a-2*h)*.33+sin(12*a+h*7)*.17;
 const r=Math.pow(Math.max(0,w),.81)*(1.175+.071*wave+.026*cos(2*a));
 const p=polar(a,r,0,.902);
 const x=p[0],y=p[1];
 // Vary the pooled top in its local tangent plane. Polar ripples
 // converge on the central pole and produce a spurious star at the lamp.
 const basin=(a:number,b:number,u:number,v:number,c:number)=>{
  const i=x-a,j=y-b;
  return Math.exp(-((i+c*j)**2*u+j*j*v));
 };
 const lobe=.049*basin(-.5,.32,9,6,.17)-.073*basin(.14,-.05,7.2,4.8,-.4)+
   .043*basin(.45,-.28,16,9,.56)+.025*basin(.45,.55,13,21,-.85)-
   .028*basin(-.61,-.39,13,28,.45)-.021*basin(-.42,.49,25,14,-1.2)+
   .008*sin(7.31*x-4.95*y+x*y*13.6)*cos(5.19*y+1.21*x);
 p[2]=h<0?-.178*(1-(1+h)**3):.477*h+lobe*smooth(h*2.1);
 p[0]+=.042*h;
 return p;
}

function measure(xyz:Float32Array,index:ArrayLike<number>){
 let sum=0;
 for(let i=0;i<index.length;i+=3){
  const a=3*index[i],b=3*index[i+1],c=3*index[i+2];
  sum+=xyz[a]*(xyz[b+1]*xyz[c+2]-xyz[b+2]*xyz[c+1])+
       xyz[a+1]*(xyz[b+2]*xyz[c]-xyz[b]*xyz[c+2])+
       xyz[a+2]*(xyz[b]*xyz[c+1]-xyz[b+1]*xyz[c]);
 }
 return sum/6;
}

export class VitreousBody{
 readonly geometry=sheet(meridians,bands,vitreousSurface);
 private rest=new Float32Array(this.geometry.attributes.position.array);
 private pooled=new Float32Array(this.rest.length);
 private volume=measure(this.rest,this.geometry.index!.array);
 private readonly n=new T.Vector3();
 private amount=0;
 constructor(){
  for(let j=0;j<=bands;j++)for(let i=0;i<=meridians;i++){
   this.pooled.set(pooled(i*PI*2/meridians,j/bands),3*(j*(meridians+1)+i));
  }
 }
 anchor(out:T.Vector3){
  return out.fromBufferAttribute(this.geometry.attributes.position,48*(meridians+1)+5);
 }
 transfer(t:number){
  if(t===this.amount)return;
  this.amount=t;
  const g=this.geometry,p=g.attributes.position,xyz=p.array as Float32Array;
  const q=smooth((t-.2)/.8);
  for(let i=0;i<xyz.length;i++)xyz[i]=this.rest[i]+q*(this.pooled[i]-this.rest[i]);
  // Match the original signed volume throughout the blend. Stretch
  // along the pull axis and compensate on the two transverse axes.
  // Scale about the supporting plane so the gel cannot sink into glass.
  const stretch=1+.206*sin(PI*t)**2;
  const xy=1/sqrt(stretch);
  const height=stretch*this.volume/measure(xyz,g.index!.array);
  const ground=-.178;
  for(let i=0;i<xyz.length;i+=3){
   xyz[i]*=xy;xyz[i+1]*=xy;
   xyz[i+2]=ground+(xyz[i+2]-ground)*height;
  }
  p.needsUpdate=true;g.computeVertexNormals();
  const normals=g.attributes.normal;
  for(let j=0;j<=bands;j++){
   const i=j*(meridians+1),k=i+meridians;
   const v=this.n.set(normals.getX(i)+normals.getX(k),normals.getY(i)+normals.getY(k),
     normals.getZ(i)+normals.getZ(k)).normalize();
   normals.setXYZ(i,v.x,v.y,v.z);normals.setXYZ(k,v.x,v.y,v.z);
  }
  g.boundingSphere=null;g.boundingBox=null;
 }
}
