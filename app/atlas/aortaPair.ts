import * as T from "three";

// In this atlas the anterior arch and ascending segment are two closed
// meshes. Both have a rounded cap at the same landmark. Only for the
// opaque pair, replace these facing lids by two halves of one short loft.
// The joint is shared in position, colour and tangent, not in picking ID.
// Place both sampling planes between vertex rows of all atlas LODs,
// including the denser mesh requested when either segment is selected.
// A plane grazing a vertex can leave two nearly coincident intersections.
const y0=1281.9,x0=5.15,z0=125,half=2.742,turn=Math.PI*2;
type Sample={angle:number;r:number;normal:T.Vector3;grey:number};
type Edge=Sample & {index:number};
const point=(p:T.BufferAttribute|T.InterleavedBufferAttribute,i:number)=>new T.Vector3().fromBufferAttribute(p,i);

function trim(g:T.BufferGeometry,side:1|-1){
 const {position:p,normal:n,color:c}=g.attributes;
 if(!g.index||g.groups.length||!p||!n||!c||c.itemSize!==4||!c.normalized||
    !(c.array instanceof Uint8Array)||p.count!==c.count||p.count!==n.count||
    Object.keys(g.attributes).length!==3||p.itemSize!==3||n.itemSize!==3)return;
 const iy=y0+side*half;
 const pos:number[]=[],norm:number[]=[],shade:number[]=[],faces:number[]=[];
 const ring:Edge[]=[],arcs=new Map<number,number>(),cuts=new Map<number,Edge>();
 const kept=new Int32Array(p.count).fill(-1);
 const out=(v:T.Vector3,u:T.Vector3,grey:number)=>{
   const i=pos.length/3;
   pos.push(v.x,v.y,v.z);norm.push(u.x,u.y,u.z);
   const a=Math.round(255*grey);
   shade.push(a,a,a,255);
   return i;
 };
 const copy=(i:number)=>{
   if(kept[i]<0)kept[i]=out(point(p,i),point(n,i),c.getX(i));
   return kept[i];
 };
 // Always intersect in the same order. Adjacent triangles must produce
 // exactly the same float coordinates even at very high magnification.
 function cross(a:number,b:number){
   const key=a*p.count+b;
   const cached=cuts.get(key);if(cached)return cached;
   const t=(iy-p.getY(a))/(p.getY(b)-p.getY(a));
   const v=point(p,a).lerp(point(p,b),t),normal=point(n,a).lerp(point(n,b),t).normalize();
   const grey=T.MathUtils.lerp(c.getX(a),c.getX(b),t);
   const x=v.x-x0,z=v.z-z0,r=Math.hypot(x,z),angle=Math.atan2(z,x);
   const hit={index:out(v,normal,grey),angle,r,normal,grey};
   cuts.set(key,hit);ring.push(hit);
   return hit;
 }
 let lip=Infinity;
 for(let i=0;i<p.count;i++){
   if(c.getW(i)!==1||c.getX(i)!==c.getY(i)||c.getY(i)!==c.getZ(i))return;
   if(p.getZ(i)>98)lip=Math.min(lip,side*(p.getY(i)-y0));
 }
 if(Math.abs(lip)>.65)return;
 const indices=g.index.array;
 for(let j=0;j<indices.length;j+=3){
   const ids=[indices[j],indices[j+1],indices[j+2]];
   // The arch also has a posterior end in this axial range.
   if(ids.every(i=>p.getZ(i)<98||side*(p.getY(i)-iy)>0)){
     faces.push(copy(ids[0]),copy(ids[1]),copy(ids[2]));
     continue;
   }
   if(ids.some(i=>p.getZ(i)<98))return;
   let first:Edge|undefined,last:Edge|undefined;
   const polygon:number[]=[];
   for(let k=0;k<3;k++){
     const a=ids[k],b=ids[(k+1)%3],low=p.getY(a)<iy;
     if(low===(side<0))polygon.push(copy(a));
     if(low===(p.getY(b)<iy))continue;
     const edge=low?cross(a,b):cross(b,a);
     if(low)first=edge;else last=edge;
     polygon.push(edge.index);
   }
   if(!first||!last)continue;
   arcs.set(first.index,last.index);
   for(let k=2;k<polygon.length;k++)faces.push(polygon[0],polygon[k-1],polygon[k]);
 }
 // Accept only one full, outward-facing and star-shaped section of
 // this specific calibrated pair. Otherwise retain both original meshes.
 if(ring.length<24||ring.length!==arcs.size)return;
 ring.sort((a,b)=>a.angle-b.angle);
 for(let i=0;i<ring.length;i++){
   const {index,angle,r,normal}=ring[i],next=ring[(i+1)%ring.length];
   const gap=(next.angle-angle+turn)%turn;
   if(arcs.get(index)!==next.index||gap<.000001||gap>.45||Math.abs(r-12)>1.65||
     normal.x*Math.cos(angle)+normal.z*Math.sin(angle)<.7)return;
 }
 const finish=()=>{
   const m=new T.BufferGeometry();
   m.setAttribute("position",new T.Float32BufferAttribute(pos,3));
   m.setAttribute("normal",new T.Float32BufferAttribute(norm,3));
   m.setAttribute("color",new T.Uint8BufferAttribute(shade,4,true));
   m.setIndex(faces);m.computeBoundingBox();m.computeBoundingSphere();
   return m;
 };
 return {ring,out,faces,finish};
}

const advance=(a:number,b:number)=>(b-a+turn)%turn;
function sample(ring:Edge[],angle:number){
 const j=ring.findIndex(v=>v.angle>angle);
 const i=j<0?0:j;
 const a=ring[(i+ring.length-1)%ring.length],b=ring[i];
 const t=advance(a.angle,angle)/advance(a.angle,b.angle);
 const normal=a.normal.clone().lerp(b.normal,t).normalize();
 const slope=-normal.y/(normal.x*Math.cos(angle)+normal.z*Math.sin(angle));
 return {r:T.MathUtils.lerp(a.r,b.r,t),normal,grey:T.MathUtils.lerp(a.grey,b.grey,t),slope};
}

// Zipper adjacent rings in angle order, including the wraparound sector.
// Keep every cut vertex: resampling the boundary itself would leave cracks.
function zip(faces:number[],lo:Edge[],hi:Edge[]){
 const mid=(ring:Edge[],i:number)=>{
   if(i===ring.length)return Infinity;
   const before=i?ring[i-1].angle:ring[ring.length-1].angle-turn;
   return (before+ring[i].angle)*.5;
 };
 let i=0,j=0;
 while(i<lo.length||j<hi.length){
   const a=lo[(i+lo.length-1)%lo.length],b=hi[(j+hi.length-1)%hi.length];
   faces.push(a.index,b.index,mid(lo,i)<=mid(hi,j)?lo[i++].index:hi[j++].index);
 }
}

export function joinAorta(ascending:T.BufferGeometry,arch:T.BufferGeometry){
 const lower=trim(ascending,-1),upper=trim(arch,1);
 if(!lower||!upper)return;
 const columns=128,rows=5,width=2*half;
 const profile=Array.from({length:columns},(_,i)=>{
   const angle=turn*(i/columns-.5);
   return {angle,a:sample(lower.ring,angle),b:sample(upper.ring,angle)};
 });
 if(profile.some(({a,b})=>Math.abs(a.r-b.r)>1.95))return;
 // Hermite interpolation matches both radius and the slope of the
 // native wall. The two halves evaluate the exact same centre ring.
 function band(mesh:NonNullable<ReturnType<typeof trim>>,t:number){
   return profile.map(({angle,a,b})=>{
     const d=b.r-a.r,u=1-t,x=Math.cos(angle),z=Math.sin(angle);
     const r=a.r+d*t*t*(3-2*t)+width*t*u*(u*a.slope-t*b.slope);
     const slope=6*t*u*d/width+u*(1-3*t)*a.slope+t*(3*t-2)*b.slope;
     const normal=a.normal.clone().lerp(b.normal,t);
     normal.y=-slope*(normal.x*x+normal.z*z);
     normal.normalize();
     const v=new T.Vector3(x0+x*r,y0+width*(t-.5),z0+z*r);
     const grey=T.MathUtils.lerp(a.grey,b.grey,t);
     return {angle,r,normal,grey,index:mesh.out(v,normal,grey)};
   });
 }
 let lo=lower.ring,hi=upper.ring;
 for(let k=1;k<=rows;k++){
   const a=band(lower,.5*k/rows),b=band(upper,1-.5*k/rows);
   zip(lower.faces,lo,a);zip(upper.faces,b,hi);
   lo=a;hi=b;
 }
 return [lower.finish(),upper.finish()] as const;
}

type Segment=T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;

// Restore in reverse order before Closeups restores its own display copies.
// A worker may replace either segment independently, including mid-orbit.
export class AortaPair{
 private cache?:{base:readonly [T.BufferGeometry,T.BufferGeometry];display:ReturnType<typeof joinAorta>};
 private visible?:readonly [Segment,Segment];
 restore(){
   if(!this.visible||!this.cache)return;
   const {base,display}=this.cache;
   this.visible.forEach((m,i)=>{if(m.geometry===display?.[i])m.geometry=base[i]});
   this.visible=undefined;
 }
 apply(ascending?:Segment,arch?:Segment){
   this.restore();
   if(!ascending||!arch)return;
   const pair=[ascending,arch] as const;
   if(pair.some(m=>!m.visible||m.material.opacity!==1||m.material.transparent||
     m.material.clippingPlanes?.length||m.material.wireframe))return;
   if(!this.cache||this.cache.base[0]!==ascending.geometry||this.cache.base[1]!==arch.geometry){
     this.dispose();
     const base=[ascending.geometry,arch.geometry] as const;
     this.cache={base,display:joinAorta(...base)};
   }
   const {display}=this.cache;
   if(!display)return;
   this.visible=pair;
   ascending.geometry=display[0];arch.geometry=display[1];
 }
 dispose(){
   this.restore();
   this.cache?.display?.forEach(g=>g.dispose());
   this.cache=undefined;
 }
}
