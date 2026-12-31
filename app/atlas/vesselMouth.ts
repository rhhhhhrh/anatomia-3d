import * as T from "three";
import type {Vec3} from "./catalog";
import {vesselBackTint} from "./dissection";
import {cavityContours} from "./sectionGeometry";

export type VesselFocus={id:string;center:Vec3;radius:number};
type Shell={positive:T.BufferGeometry;negative:T.BufferGeometry};
type Vertex={collision?:Vertex;p:T.Vector3;n:T.Vector3;d:number;faces:Face[];ids:number[];shade:number;partial?:boolean};
type Face=[Vertex,Vertex,Vertex];
type Rim={points:Vertex[];center:T.Vector3;radius:number;axis:T.Vector3};
type Output={xyz:number[];normal:number[];color:number[];index:number[]};

// Only the verified boundaries of a clipped, closed atlas vessel participate.
// Welding here is by identical coordinates. In particular, an adjacent vessel
// and a second mouth belonging to the same branch are never joined by distance.
export const mouthDepth=13;
function neighbourhood(geometry:T.BufferGeometry,plane:T.Plane){
 const {position,normal}=geometry.attributes,t=geometry.index?.array;
 if(!t||!normal||position.count!==normal.count)return;
 // Number-to-string conversion of every position dominates a close cut.
 // The numeric key is only a bucket. Equality still checks all three
 // unrounded components, so even a collision cannot weld adjacent walls.
 const buckets=new Map<number,Vertex>(),points=new Array<Vertex|undefined>(position.count);
 const key=(p:T.Vector3)=>p.x+.676139*p.y+.301195*p.z;
 function exact(p:T.Vector3){
   let v=buckets.get(key(p));
   while(v&&!v.p.equals(p))v=v.collision;
   return v;
 }
 const p=new T.Vector3(),n=new T.Vector3();
 const eps=.00013;
 for(let i=0;i<position.count;i++){
   p.fromBufferAttribute(position,i);
   const d=plane.distanceToPoint(p);
   if(!Number.isFinite(d)||d< -eps)return;
   if(d>mouthDepth)continue;
   let v=exact(p);
   if(!v){
     v={p:p.clone(),n:new T.Vector3(),d:Math.max(0,d),faces:[],ids:[],shade:geometry.attributes.color?.getX(i)??1};
     const h=key(p);
     v.collision=buckets.get(h);buckets.set(h,v);
   }
   v.n.add(n.fromBufferAttribute(normal,i));v.ids.push(i);points[i]=v;
 }
 for(const head of buckets.values())for(let v:Vertex|undefined=head;v;v=v.collision)v.n.normalize();
 const open=new Map<Vertex,Set<Vertex>>();
 function side(a:Vertex,b:Vertex){
   if(a.d>eps||b.d>eps)return;
   if(open.get(b)?.delete(a))return;
   if(!open.has(a))open.set(a,new Set());
   open.get(a)!.add(b);
 }
 for(let i=0;i<t.length;i+=3){
   const a=points[t[i]],b=points[t[i+1]],c=points[t[i+2]];
   if(!a||!b||!c){
     if(a)a.partial=true;if(b)b.partial=true;if(c)c.partial=true;
     continue;
   }
   if(a===b||b===c||a===c)continue;
   const face:Face=[a,b,c];
   a.faces.push(face);b.faces.push(face);c.faces.push(face);
   side(a,b);side(b,c);side(c,a);
 }
 const rings:Vertex[][]=[],next=new Map<Vertex,Vertex>();
 for(const [v,to] of open){
   if(to.size>1)return;
   for(const q of to)next.set(v,q);
 }
 while(next.size){
   const start=next.keys().next().value!,ring:Vertex[]=[];
   let v=start;
   do{
     ring.push(v);
     const q=next.get(v);
     if(!q||ring.length>512)return;
     next.delete(v);v=q;
   }while(v!==start);
   if(ring.length>=7)rings.push(ring);
 }
 return {rings,exact};
}

// Fit the axis at the cut from the outward normals, weighted by arc length.
// Reject grazing, self-crossing and strongly flattened sections. The radius
// is used for display scale only, never to replace the observed perimeter.
function fitRim(points:Vertex[],plane:T.Plane):Rim|undefined{
 const N=plane.normal,U=new T.Vector3(1,0,0);
 if(Math.abs(N.x)>.8)U.set(0,1,0);
 U.projectOnPlane(N).normalize();
 const V=new T.Vector3().crossVectors(N,U);
 const first=points[0].p,center=new T.Vector3();
 let area=0,len=0,xx=0,xy=0,yy=0,xz=0,yz=0;
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
 for(let i=0;i<points.length;i++){
   const s=points[i],e=points[(i+1)%points.length],h=s.p.distanceTo(e.p);
   const w=c.crossVectors(a.subVectors(s.p,first),b.subVectors(e.p,first)).dot(N);
   area+=w;len+=h;
   center.addScaledVector(a,w).addScaledVector(b,w);
   const x=s.n.dot(U),y=s.n.dot(V),z=s.n.dot(N);
   xx+=h*x*x;xy+=h*x*y;yy+=h*y*y;xz+=h*x*z;yz+=h*y*z;
 }
 const radius=Math.sqrt(Math.abs(area)/(2*Math.PI)),det=xx*yy-xy*xy;
 if(!(radius>=.27&&radius<4.7&&2*Math.PI*Math.abs(area)>.7*len*len&&det>.003*len*len))return;
 center.divideScalar(area*3).add(first);
 plane.projectPoint(center,center);
 const axis=N.clone().addScaledVector(U,(xy*yz-yy*xz)/det).addScaledVector(V,(xy*xz-xx*yz)/det);
 if(!(axis.lengthSq()<3.8))return;
 let turn=0;
 for(let i=0;i<points.length;i++){
   a.subVectors(points[i].p,center);
   b.subVectors(points[(i+1)%points.length].p,center);
   const sweep=Math.atan2(c.crossVectors(a,b).dot(N)*Math.sign(area),a.dot(b));
   if(sweep<-.0002||sweep>1.35||a.dot(points[i].n)<.29*radius||a.lengthSq()>4*radius*radius)return;
   turn+=sweep;
 }
 if(Math.abs(turn-2*Math.PI)>.001)return;
 return {points,center,radius,axis};
}

// The inner lining is an inset copy of neighbouring triangles. It follows
// the original bend and rejoins the unmodified exterior inside this segment.
// End the inset early at an approaching fork. Never invent a connecting tube.
function inset(rim:Rim,span:number,thickness:number){
 const {points,radius:r,center,axis}=rim,limit=span*r;
 const faces=new Set<Face>(),offset=new Map<Vertex,T.Vector3>(),edge=new Set(points);
 const stack=points.slice();
 const radial=new T.Vector3();
 while(stack.length){
   const v=stack.pop()!;
   if(offset.has(v)||v.d>=limit)continue;
   radial.copy(v.p).sub(center).addScaledVector(axis,-v.d);
   if(v.partial||(v.d<.00014&&!edge.has(v))||radial.dot(v.n)<.21*r||radial.lengthSq()>4.41*r*r)return;
   const f=1-T.MathUtils.smoothstep(v.d/limit,.32,1);
   if(f<.055)continue;
   const d=v.p.clone().addScaledVector(radial,-thickness*f).addScaledVector(axis,r*.052*f);
   offset.set(v,d);
   for(const face of v.faces)if(!faces.has(face)){
     faces.add(face);for(const u of face)stack.push(u);
   }
 }
 if(!faces.size||offset.size<=points.length)return;
 return {faces,offset};
}

type Contact={dir:T.Vector3;limit:number;push:number};
type Work={id:string;rim:Rim;back:Rim;pieces:Shell;target:boolean;contacts:Contact[]};
type Warped={changed:Map<Vertex,T.Vector3>;patch:Patch};
type Patch=NonNullable<ReturnType<typeof inset>>;

function extent(rim:Rim,dir:T.Vector3){
 return Math.max(...rim.points.map(v=>v.p.dot(dir)));
}

// Some closed surface envelopes interpenetrate slightly in the source atlas.
// On the two *display* halves only, simulate light compression where two
// supported mouths touch. Limit motion to the tangent plane. Never translate
// the branch centre or join the loops. Exclude actual forks/deep overlaps.
function contact(a:Work,b:Work){
 const r=a.rim.radius,s=b.rim.radius,dir=b.rim.center.clone().sub(a.rim.center);
 if(dir.lengthSq()>4.5*(r+s)**2||dir.lengthSq()<.55*(r+s)**2)return;
 dir.normalize();
 const other=dir.clone().negate(),left=extent(a.rim,dir),right=extent(b.rim,other);
 const fraction=(left+right)/(r+s);
 if(fraction<-.065||fraction>.178)return;
 const push=Math.max(0,fraction+.009);
 a.contacts.push({dir,limit:left,push:r*push});
 b.contacts.push({dir:other,limit:right,push:s*push});
}

// Obtain transverse scale from the second moments of the measured polygon.
// Suppress high angular frequencies from the coarse, faceted input at the
// cut. Bound changes to 6% of radius and fade out on the neighbouring mesh.
function shape(rim:Rim,plane:T.Plane){
 const {center,points}=rim;
 const u=points[0].p.clone().sub(center).projectOnPlane(plane.normal).normalize();
 const v=new T.Vector3().crossVectors(plane.normal,u);
 const p=points.map(s=>new T.Vector2(s.p.dot(u)-center.dot(u),s.p.dot(v)-center.dot(v)));
 let xx=0,xy=0,yy=0,area=0;
 for(let i=0;i<p.length;i++){
   const a=p[i],b=p[(i+1)%p.length],w=a.cross(b);
   area+=w;
   xx+=w*(a.x*a.x+b.x*b.x+a.x*b.x);
   yy+=w*(a.y*a.y+b.y*b.y+a.y*b.y);
   xy+=w*(a.x*a.y+b.x*b.y+.5*(a.x*b.y+b.x*a.y));
 }
 const k=1.5*area/(xx*yy-xy*xy);
 return (radial:T.Vector3)=>{
   const x=u.dot(radial),y=v.dot(radial);
   const rho=Math.sqrt(k*(yy*x*x-2*xy*x*y+xx*y*y));
   return rho>.67&&rho<1.48?T.MathUtils.clamp((1/rho-1)*.77,-.06,.06):0;
 };
}

function sculpt(rim:Rim,plane:T.Plane,thickness:number,contacts:Contact[]):Warped|undefined{
 const {radius:r,center,axis}=rim,round=shape(rim,plane);
 const patch=inset(rim,2.45,thickness)??inset(rim,1.55,thickness)??inset(rim,.92,thickness);
 if(!patch)return;
 const radial=new T.Vector3(),changed=new Map<Vertex,T.Vector3>();
 for(const [vertex,lining] of patch.offset){
   const {p,d}=vertex;
   const weight=1-T.MathUtils.smoothstep(d/r,.06,.87);
   if(!weight)continue;
   radial.copy(p).sub(center).addScaledVector(axis,-d);
   const q=p.clone().addScaledVector(radial,round(radial)*weight);
   for(const {dir,limit,push} of contacts){
     // Upper bound measured on the original projected contour. The soft
     // roll-off avoids a crease where the contact patch ends.
     const width=.04*r+1.39*push,x=q.dot(dir)-limit;
     const shift=x>0?push+.85*x:push*Math.exp(x/width);
     q.addScaledVector(dir,-Math.min(.22*r,shift)*weight);
   }
   if(q.distanceToSquared(p)>.25**2*r*r)return;
   const delta=q.clone().sub(p);
   lining.addScaledVector(delta,1-thickness);
   changed.set(vertex,q);
 }
 const a=new T.Vector3(),b=new T.Vector3(),before=new T.Vector3(),after=new T.Vector3();
 for(const [i,j,k] of patch.faces){
   before.crossVectors(a.subVectors(j.p,i.p),b.subVectors(k.p,i.p));
   if(before.lengthSq()<1e-16)continue;
   for(const field of [changed,patch.offset]){
     const p=field.get(i)??i.p;
     after.crossVectors(a.subVectors(field.get(j)??j.p,p),b.subVectors(field.get(k)??k.p,p));
     if(after.dot(before)<.12*before.lengthSq())return;
   }
 }
 return {changed,patch};
}

function commit(field:Map<Vertex,T.Vector3>,mesh:T.BufferGeometry){
 const a=mesh.attributes.position;
 for(const [vertex,q] of field){
   vertex.p.copy(q);
   for(const id of vertex.ids)a.setXYZ(id,q.x,q.y,q.z);
 }
}

function fill(out:Output,f:number,rim:Rim,plane:T.Plane,patch:Patch){
 const {points,center,axis,radius}=rim;
 const {offset,faces}=patch;
 const {xyz,normal,color,index}=out;
 const ids=new Map<Vertex,number>();
 const shade=new T.Vector3(),toward=plane.normal.clone().negate();
 function vertex(p:T.Vector3,n:T.Vector3,c:number,warm:number){
   xyz.push(p.x,p.y,p.z);
   normal.push(n.x,n.y,n.z);
   color.push(c,c*warm,c*warm);
   return xyz.length/3-1;
 }
 function inner(v:Vertex){
   let id=ids.get(v);
   if(id===undefined){
     // Fade to the same interior finish as the back of the source shell.
     // The last row is shared in position, normal and light response.
     const ao=offset.has(v)?1-T.MathUtils.smoothstep(v.d/radius,0,1.32):0;
     id=vertex(offset.get(v)??v.p,shade.copy(v.n).negate(),vesselBackTint*v.shade+.43*ao,1-.105*ao);
     ids.set(v,id);
   }
   return id;
 }
 for(const [a,b,c] of faces)index.push(inner(a),inner(c),inner(b));
 // Recess the rolled cut edge into its own half. The exposed side is
 // measurable geometry. Where it passes under the myocardium, the existing
 // heart surface occludes the lip instead of competing at equal depth.
 const p=new T.Vector3(),inward=new T.Vector3();
 let prev:number[]=[];
 for(const [t,d,s,c,w] of [[0,0,0,.84,1],[.1,.012,.65,1.3,1.58],[.27,.016,1,1.48,1.72],
   [.76,.023,1,1.16,1.39],[.94,.032,.68,1.24,1.34],[1,.052,0,.76,.92]]){
   const row=points.map(v=>{
     const a=p.copy(v.p).lerp(center,t*f).addScaledVector(axis,d*radius);
     inward.copy(v.n).negate();
     shade.copy(inward).lerp(toward,t===0?.84:s).normalize();
     return vertex(t===1?offset.get(v)!:a,shade,c,w);
   });
   if(prev.length)for(let j=0;j<row.length;j++){
     const k=(j+1)%row.length;
     index.push(prev[k],prev[j],row[j],prev[k],row[j],row[k]);
   }
   prev=row;
 }
}
function build(data:Output){
 const g=new T.BufferGeometry();
 g.setAttribute("position",new T.Float32BufferAttribute(data.xyz,3));
 g.setAttribute("normal",new T.Float32BufferAttribute(data.normal,3));
 g.setAttribute("color",new T.Float32BufferAttribute(data.color,3));
 g.setIndex(data.index);return g;
}

function exposedMouths(wall:T.BufferGeometry,plane:T.Plane){
 const section=cavityContours(wall,plane,[]);
 if(!section)return;
 const {slice:{origin,u,v},contours:[edges]}=section;
 return (center:T.Vector3,radius:number)=>{
   const at=center.clone().sub(origin),x=at.dot(u),y=at.dot(v);
   let inside=false,best=Infinity;
   for(const [a,b] of edges){
     if((a.y>y)!==(b.y>y)&&a.x+(b.x-a.x)*(y-a.y)/(b.y-a.y)>x)inside=!inside;
     const dx=b.x-a.x,dy=b.y-a.y;
     const t=T.MathUtils.clamp(((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy),0,1);
     best=Math.min(best,(x-a.x-dx*t)**2+(y-a.y-dy*t)**2);
   }
   return (inside?-1:1)*Math.sqrt(best)/radius;
 };
}

export function vesselMouths(parts:Map<string,Shell>,wall:T.BufferGeometry,plane:T.Plane){
 const clearance=exposedMouths(wall,plane);
 const targets:VesselFocus[]=[],work:Work[]=[];
 const layers=new Map<string,Shell>();
 if(!clearance)return {layers,targets};
 const back=plane.clone().negate();
 for(const [id,pieces] of parts){
   const a=neighbourhood(pieces.positive,plane),b=neighbourhood(pieces.negative,back);
   if(!a||!b)continue;
   const mates=new Map<Vertex,Vertex[]>();
   for(const ring of b.rings)for(const v of ring)mates.set(v,ring);
   for(const loop of a.rings){
     const rim=fitRim(loop,plane);
     if(!rim)continue;
     const distance=clearance(rim.center,rim.radius);
     if(!(distance>-.42))continue;
     const reverse=loop.map(({p})=>b.exact(p));
     const ring=reverse[0]&&mates.get(reverse[0]);
     if(!ring||ring.length!==loop.length||!reverse.every(v=>v&&mates.get(v)===ring))continue;
     const opposite=reverse.reverse() as Vertex[];
     if(!fitRim(opposite,back))continue;
     // Store matching vertices in reverse cyclic order on the two halves.
     const far={...rim,points:opposite,axis:rim.axis.clone().negate()};
     work.push({id,pieces,rim,back:far,target:distance>.32&&rim.radius>.44,contacts:[]});
   }
 }
 if(work.length>96)return {layers,targets};
 for(let i=0;i<work.length;i++)for(let j=i+1;j<work.length;j++)contact(work[i],work[j]);
 const empty=():Output=>({xyz:[],normal:[],color:[],index:[]});
 const rows=new Map<string,{a:Output;b:Output}>();
 const used=new Set<Vertex>();
 const proposals:{work:Work;pos:Warped;neg:Warped;f:number}[]=[];
 for(const item of work){
   const {id,rim,back:far,contacts}=item;
   const f=(id==="coronary-sinus"||id==="marginal-vein") ? .19 : .26;
   const pos=sculpt(rim,plane,f,contacts),neg=sculpt(far,back,f,contacts);
   if(!pos||!neg)continue;
   // No face fan can be reused by a neighbouring outlet.
   const nodes=[...pos.patch.offset.keys(),...neg.patch.offset.keys()];
   if(nodes.some(v=>used.has(v)))continue;
   for(const v of nodes)used.add(v);
   // Float32 positions close to an oblique plane can have opposite signed
   // round-off. Use one actual opening, including its soft contact points.
   for(let i=0;i<rim.points.length;i++){
     const x=pos.changed.get(rim.points[i]),v=far.points[far.points.length-1-i];
     if(x&&neg.changed.has(v))neg.changed.set(v,x);
   }
   proposals.push({work:item,pos,neg,f});
 }
 // Verify a separating plane after compression. Deep overlaps and forks
 // remain visible as the original outlines, never two intersecting lips.
 const rejected=new Set<Work>();
 for(const {work:a,pos,neg} of proposals)for(const b of work){
   if(a===b)continue;
   const dir=b.rim.center.clone().sub(a.rim.center);
   if(dir.length()>2.25*(a.rim.radius+b.rim.radius))continue;
   dir.normalize();
   const nearby=proposals.find(p=>p.work===b);
   const limit=Math.min(...b.rim.points.map(v=>(nearby?.pos.changed.get(v)??v.p).dot(dir)));
   const points=a.rim.points.map(v=>pos.changed.get(v)??v.p);
   const edge=[...points,...a.back.points.map(v=>neg.changed.get(v)??v.p)];
   if(edge.some(p=>p.dot(dir)>=limit-.00025)){
     rejected.add(a);rejected.add(b);
   }
 }
 for(const {work:item,pos,neg,f} of proposals){
   if(rejected.has(item))continue;
   const {id,pieces,rim,back:far,target}=item;
   commit(pos.changed,pieces.positive);commit(neg.changed,pieces.negative);
   const row=rows.get(id)??{a:empty(),b:empty()};
   fill(row.a,f,rim,plane,pos.patch);fill(row.b,f,far,back,neg.patch);
   rows.set(id,row);
   if(target)targets.push({id,center:rim.center.toArray() as Vec3,radius:rim.radius});
 }
 for(const [id,row] of rows)layers.set(id,{positive:build(row.a),negative:build(row.b)});
 return {layers,targets};
}
