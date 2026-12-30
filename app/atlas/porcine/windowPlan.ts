import * as T from "three";

const V=T.Vector2;
function cross(a:T.Vector2,b:T.Vector2,c:T.Vector2){
 return (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
}
function half(points:T.Vector2[]){
 const out:T.Vector2[]=[];
 for(const p of points){
  while(out.length>1&&cross(out[out.length-2],out[out.length-1],p)<=0)out.pop();
  out.push(p);
 }
 return out.slice(0,-1);
}

function hull(points:T.Vector2[]){
 const ordered=points.slice().sort((a,b)=>a.x-b.x||a.y-b.y);
 return [...half(ordered),...half(ordered.reverse())];
}

/** A click makes a small octagon. A straight stroke produces an elongated
 * slot. For a loop, simplify the convex hull that is actually previewed. */
export function outline(points:T.Vector2[],radius:number){
 const trace=points.filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y));
 if(!trace.length||!(radius>0)||!Number.isFinite(radius))return [];
 const a=trace[0];
 const b=trace.reduce((p,q)=>q.distanceToSquared(a)>p.distanceToSquared(a)?q:p);
 if(b.distanceTo(a)<6)return Array.from({length:8},(_,i)=>
  new V(Math.cos(i*Math.PI/4),Math.sin(i*Math.PI/4)).multiplyScalar(radius).add(a));
 const border=hull(trace);
 const gap=Math.max(...border.map(p=>Math.abs(cross(a,b,p))))/b.distanceTo(a);
 if(gap<Math.max(5,radius*.28)){
  const axis=b.clone().sub(a).normalize().multiplyScalar(radius*.45);
  const side=new V(-axis.y,axis.x);
  return [a.clone().sub(axis),a.clone().sub(side),b.clone().sub(side),
          b.clone().add(axis),b.clone().add(side),a.clone().add(side)];
 }
 // Remove the least significant corners, preserving real cursor positions.
 while(border.length>3){
  let best=Infinity,j=0;
  const n=border.length;
  for(let i=0;i<n;i++){
   const p=border[(n+i-1)%n],r=border[(i+1)%n];
   const error=Math.abs(cross(p,border[i],r))/Math.max(.001,p.distanceTo(r));
   if(error<best){best=error;j=i}
  }
  if(n<=8&&best>Math.max(1.5,radius*.048))break;
  border.splice(j,1);
 }
 return border;
}

export type WindowPlan={
 eye:T.Vector3;
 center:T.Vector3;
 rim:T.Vector3[];
 normal:T.Vector3;
 sides:T.Plane[];
 available:number;
};

/** Rays and all lengths are in specimen coordinates. Side planes converge
 * on the camera, so a point on the border cannot drift when changing depth.
 * The floor follows the view ray through the touched surface. */
export function planWindow(eye:T.Vector3,contact:T.Vector3,rays:T.Vector3[],farSupport:(n:T.Vector3)=>number){
 const normal=eye.clone().sub(contact);
 const distance=normal.length();
 if(!(distance>1e-7)||!Number.isFinite(distance)||rays.length<3||rays.length>8)return;
 normal.normalize();
 const available=normal.dot(contact)-farSupport(normal);
 if(!(available>1e-6)||!Number.isFinite(available))return;
 const rim:T.Vector3[]=[];
 for(const ray of rays){
  const q=-normal.dot(ray);
  if(!(q>1e-8)||!Number.isFinite(q))return;
  rim.push(eye.clone().addScaledVector(ray,distance/q));
 }
 const center=rim.reduce((s,p)=>s.add(p),new T.Vector3()).multiplyScalar(1/rim.length);
 const sides:T.Plane[]=[];
 for(let i=0;i<rim.length;i++){
  const face=new T.Plane().setFromCoplanarPoints(eye,rim[i],rim[(i+1)%rim.length]);
  const d=face.distanceToPoint(center);
  if(!Number.isFinite(d)||Math.abs(d)<available*1e-6)return;
  if(d<0)face.negate();
  if(rim.some(p=>face.distanceToPoint(p)<-available*1e-5))return;
  sides.push(face);
 }
 return {eye,center,rim,normal,sides,available};
}

// Scale in the original contact plane, not in the current camera.
// The centre and floor are invariant when rotating a pending selection.
export function atDepth(plan:WindowPlan,percent:number,span=100){
 const {eye,center,normal,available}=plan;
 const factor=T.MathUtils.clamp(Number.isFinite(span)?span:100,25,160)*.01;
 const rim=factor===1?plan.rim:plan.rim.map(p=>center.clone().lerp(p,factor));
 const sides=factor===1?plan.sides:rim.map((point,i)=>{
  const face=new T.Plane().setFromCoplanarPoints(eye,point,rim[(i+1)%rim.length]);
  return face.distanceToPoint(center)<0?face.negate():face;
 });
 const amount=Number.isFinite(percent)?T.MathUtils.clamp(percent,2,100):25;
 const distance=normal.dot(eye)-normal.dot(center);
 const depth=available*(amount===100?1.0001:amount*.01);
 const floor=new T.Plane(normal.clone(),depth-normal.dot(center));
 const base=rim.map(p=>eye.clone().lerp(p,1+depth/distance));
 return {rim,base,cell:[...sides,floor]};
}
