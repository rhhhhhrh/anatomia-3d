import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {gloveGeometry} from "../app/atlas/porcine/gloveGeometry";
import {cuffRelief} from "../app/atlas/porcine/glovePleats";

const V=T.Vector3;
test("the cuff lighting normal agrees with the actual relief on a curved tangent plane",()=>{
 const axis=new V(.097,1,.194).normalize();
 const point=new V(),u=new V(),v=new V(),n=new V(),measured=new V(),offset=new V();
 const eps=.0001;
 const height=(t:T.Vector3,k:number)=>{
  offset.copy(point).addScaledVector(t,k);
  return cuffRelief(offset.x,offset.y,offset.z,n.clone());
 };
 const derivative=(t:T.Vector3)=>(height(t,eps)-height(t,-eps))/(2*eps);
 let peaks=0,troughs=0;
 for(let y=-77.7;y< -33;y+=1.05)for(let j=0;j<23;j++){
  const a=2*Math.PI*j/23;
  point.set(-4+.097*(y+35)+32*Math.sin(a),y,-18+.194*(y+35)+24*Math.cos(a));
  n.set(Math.sin(a)/32,0,Math.cos(a)/24).normalize();
  n.addScaledVector(axis,-axis.dot(n)).normalize();
  u.crossVectors(n,axis).normalize();
  v.crossVectors(n,u).normalize();
  const h=cuffRelief(point.x,point.y,point.z,measured.copy(n));
  const target=n.clone().addScaledVector(u,-derivative(u)).addScaledVector(v,-derivative(v)).normalize();
  assert.ok(Number.isFinite(h)&&Math.abs(h)<1);
  assert.ok(Math.abs(measured.lengthSq()-1)<1e-6&&measured.distanceTo(target)<1e-4);
  if(h>.065)peaks++;
  if(h<-.12)troughs++;
 }
 assert.ok(peaks>55&&troughs>55);
});

function correlation(a:number[],b:number[]){
 const mean=(x:number[])=>x.reduce((s,v)=>s+v,0)/x.length;
 const x=mean(a),y=mean(b);
 let sx=0,sy=0,sxy=0;
 for(let i=0;i<a.length;i++){
  const u=a[i]-x,v=b[i]-y;
  sx+=u*u;sy+=v*v;sxy+=u*v;
 }
 return sxy/Math.sqrt(sx*sy);
}

test("neither cuff brightness nor relief repeats the old collision ripple in either mesh budget",()=>{
 for(const compact of [true,false]){
  const geometry=gloveGeometry("left",compact,"cup");
  const {position:p,normal:n,gloveForm:f,gloveFold:h,gloveRest:r,color:c}=geometry.attributes;
  assert.deepEqual(p.array,r.array);
  const height:number[]=[],colour:number[]=[],wave:number[]=[],slope:number[]=[],phase:number[]=[];
  const contact=new V(),form=new V();
  for(let i=0;i<p.count;i++){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
   contact.fromBufferAttribute(n,i);form.fromBufferAttribute(f,i);
   assert.ok(Math.abs(form.lengthSq()-1)<1e-5&&form.dot(contact)>.95);
   if(y<=-74||y>=-43||z<=-11)continue;
   const w=y+53,t=w+.17*x+1.7*Math.sin(.16*x+.3)+.22*z+.65*Math.sin(.32*x+w*.2);
   wave.push(Math.sin(t*1.03));phase.push(Math.cos(t*1.03));
   height.push(h.getX(i));colour.push(c.getY(i));slope.push(f.getY(i));
  }
  assert.ok(height.length>500&&Math.max(...height)>.12&&Math.min(...height)<-.31);
  assert.ok(Math.abs(correlation(height,wave))<.18);
  assert.ok(Math.abs(correlation(colour,wave))<.18);
  assert.ok(Math.abs(correlation(slope,phase))<.55);
  geometry.dispose();
 }
});
