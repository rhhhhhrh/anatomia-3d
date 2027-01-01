import {Vector2,Vector3} from "three";

const {abs,max,min,ceil}=Math;
type Point=Vector2;
type Hit={local:Vector3};
export type Trace={points:Point[];extent:number;bent:boolean;invalid:boolean};

// Record in CSS pixels before animation-frame throttling. The screen samples
// live only for this press; a saved bench contains the fitted 3D curve.
export class StrokeTrail{
 private readonly points:Point[]=[];
 private overflow=false;
 constructor(start:Point){this.record(start)}
 record(p:Point){
  if(this.overflow)return;
  if(!Number.isFinite(p.x+p.y)){this.overflow=true;return}
  const end=this.points.at(-1);
  if(end&&end.distanceToSquared(p)<.64)return;
  // Collapse exact in-order events without eating a reversal.
  const prev=this.points.at(-2);
  if(prev&&end&&distanceSq(end,prev,p)<1e-6){end.copy(p);return}
  if(this.points.length>=1024){this.overflow=true;return}
  this.points.push(p.clone());
 }
 trace(to:Point):Trace{
  if(!Number.isFinite(to.x+to.y))return {points:[],extent:0,bent:true,invalid:true};
  const a=this.points.slice(),p=a[0];
  if(!this.overflow){
   if(a.length>1&&a[a.length-1].distanceToSquared(to)<.64)a.pop();
   if(!a.at(-1)?.equals(to))a.push(to);
  }
  let extent=0,back=0,deviation=0,last=0;
  const line=to.clone().sub(p).normalize();
  for(const item of a){
   extent=max(extent,p.distanceTo(item));
   deviation=max(deviation,distanceSq(item,p,to));
   const dot=(item.x-p.x)*line.x+(item.y-p.y)*line.y;
   back=max(back,last-dot);last=max(last,dot);
  }
  const bent=this.overflow||deviation>1.55**2||back>2.25;
  if(!bent)return {points:[p,to],extent,bent,invalid:false};
  // Reject substantial crossings before simplification. A tiny local
  // cursor wobble is allowed to collapse into its neighbouring segment.
  const points=simplify(a,.82);
  return {points,extent,bent,invalid:this.overflow||points.length>128||crosses(a)};
 }
}

function distanceSq(p:Point,a:Point,b:Point){
 const x=b.x-a.x,y=b.y-a.y,u=p.x-a.x,v=p.y-a.y;
 const t=max(0,min(1,(x*u+y*v)/(x*x+y*y||1)));
 return (u-t*x)**2+(v-t*y)**2;
}
function simplify(a:Point[],error:number){
 const keep=new Set([0,a.length-1]),stack=[[0,a.length-1]];
 while(stack.length){
  const [i,j]=stack.pop()!;
  let best=error*error,far=i;
  for(let k=i+1;k<j;k++){
   const d=distanceSq(a[k],a[i],a[j]);
   if(d>best){best=d;far=k}
  }
  if(far===i)continue;
  keep.add(far);stack.push([i,far],[far,j]);
 }
 return [...keep].sort((x,y)=>x-y).map(i=>a[i]);
}
function crosses(a:Point[]){
 const turn=(a:Point,b:Point,c:Point)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
 for(let i=1;i<a.length;i++){
  const p=a[i-1],q=a[i];
  let length=0;
  for(let j=i+2;j<a.length;j++){
   const u=a[j-1],v=a[j];
   length+=u.distanceTo(a[j-2]);
   if(length<3||min(p.x,q.x)>max(u.x,v.x)||min(u.x,v.x)>max(p.x,q.x)||
    min(p.y,q.y)>max(u.y,v.y)||min(u.y,v.y)>max(p.y,q.y))continue;
   if(turn(p,q,u)*turn(p,q,v)<=0&&turn(u,v,p)*turn(u,v,q)<=0)return true;
  }
 }
 return false;
}

// Sample each original turn and the intervening spans on the undeformed
// specimen. A gap clips the remaining stroke; it never joins two islands.
export function followSurface<H extends Hit>(points:Point[],first:H,eye:Vector3,
  pick:(p:Point)=>H|undefined){
 const hits=[first],cursor=new Vector2(),normal=new Vector3(),step=new Vector3();
 let extent=0,length=0,edge=false;
 for(let i=1;i<points.length;i++)length+=points[i-1].distanceTo(points[i]);
 if(length<8||!Number.isFinite(length))return;
 const spacing=min(4,length/6);
 const sample=(p:Point)=>{
  const hit=pick(p);if(!hit)return;
  const last=hits[hits.length-1].local;
  normal.subVectors(eye,last).normalize();
  step.subVectors(hit.local,last).normalize();
  return abs(normal.dot(step))>.96?undefined:hit;
 };
 const tip=points[0].clone();
 function push(hit:H,position:Point){
  hits.push(hit);tip.copy(position);
  extent=max(extent,points[0].distanceTo(tip));
 }
 outer:for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],span=a.distanceTo(b),n=ceil(span/spacing);
  for(let j=1;j<=n;j++){
   // No unbounded ray loop, even with a pointer released off-screen.
   if(hits.length>512)return;
   const next=sample(cursor.lerpVectors(a,b,j/n));
   if(next){push(next,cursor);continue}
   let l=(j-1)/n,r=j/n,tail:H|undefined;
   for(let k=0;k<9&&(r-l)*span>.55;k++){
    const mid=(l+r)*.5,h=sample(cursor.lerpVectors(a,b,mid));
    if(h){l=mid;tail=h}else r=mid;
   }
   if(tail)push(tail,cursor.lerpVectors(a,b,l));
   edge=true;break outer;
  }
 }
 if(extent<8||hits.length<3)return;
 return {hits,tip,edge};
}
