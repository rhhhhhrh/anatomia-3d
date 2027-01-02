import {archShape} from "./carpReverse";
import * as T from "three";

type Layer={id?:string;geometry:T.BufferGeometry};
const {smoothstep:smooth,lerp}=T.MathUtils;
type Spec=readonly [number,number,number,number];
const mounted=new WeakMap<T.BufferGeometry,Spec>();
let template:T.BufferGeometry|undefined;

// Mesh-space registration. The source flank has already been thickened
// and both halves have been posed. Never apply this to an old scene,
// a separated fragment or an independently loaded catalogue part.
function revision(g:T.BufferGeometry){
 const {position:p}=g.attributes,index=g.index;
 if(!index||!p||p.itemSize!==3||g.drawRange.start!==0||g.drawRange.count<index.count)return;
 let h=0x811c9dc5;
 for(let i=0;i<p.count;i++){
  h=Math.imul(h^Math.round(p.getX(i)*1000),16777619);
  h=Math.imul(h^Math.round(p.getY(i)*1000),16777619);
  h=Math.imul(h^Math.round(p.getZ(i)*1000),16777619);
 }
 for(let i=0;i<index.count;i++)h=Math.imul(h^index.getX(i),16777619);
 return h>>>0;
}
// This exact position/index signature follows nativeClusters.shells.
function signature(g:T.BufferGeometry){
 const p=g.attributes.position,index=g.index!;
 const bits=new Uint32Array(p.array.buffer,p.array.byteOffset,p.count*3);
 let h=0x811c9dc5;
 for(let i=0;i<bits.length;i++)h=Math.imul(h^bits[i],16777619);
 for(let i=0;i<index.count;i++)h=Math.imul(h^index.getX(i),16777619);
 return h>>>0;
}
export function trunkSpec(g:T.BufferGeometry){
 const spec=mounted.get(g);
 if(spec&&g.attributes.position?.count===spec[1]&&g.index?.count===spec[2]*3&&
    g.attributes.position.array instanceof Float32Array&&g.attributes.position.itemSize===3&&
    g.drawRange.start===0&&g.drawRange.count>=g.index.count&&signature(g)===spec[3])return spec;
}
export const fittedTrunk=(g:T.BufferGeometry)=>!!trunkSpec(g);

// Re-issue only an intact, already registered assembly. Fragments
// and geometries modified outside the mount never acquire a stamp.
export function archTrunk(g:T.BufferGeometry){
 const spec=trunkSpec(g);
 if(!spec)return false;
 archShape(g);mounted.set(g,[spec[0],spec[1],spec[2],signature(g)]);
 return true;
}

// Paired inner walls, sampled in specimen coordinates from the actual
// fitted triangles. The chart stops before the independent scale caps.
const left=-120,low=-42,width=481,height=209,scale=2;
function bed(g:T.BufferGeometry,last:number,side:number){
 const p=g.attributes.position,index=g.index!;
 const field=new Float32Array(width*height).fill(1000);
 const at=new T.Vector3(),u=new T.Vector3(),v=new T.Vector3();
 for(let f=0;f<index.count;f+=3){
  const i=index.getX(f),j=index.getX(f+1),k=index.getX(f+2);
  if(Math.max(i,j,k)>=last)continue;
  at.fromBufferAttribute(p,i);u.fromBufferAttribute(p,j);v.fromBufferAttribute(p,k);
  const x0=Math.max(0,Math.ceil((Math.min(at.x,u.x,v.x)-left)*scale));
  const x1=Math.min(width-1,Math.floor((Math.max(at.x,u.x,v.x)-left)*scale));
  const y0=Math.max(0,Math.ceil((Math.min(at.y,u.y,v.y)-low)*scale));
  const y1=Math.min(height-1,Math.floor((Math.max(at.y,u.y,v.y)-low)*scale));
  u.sub(at);v.sub(at);
  const det=u.x*v.y-u.y*v.x;
  if(Math.abs(det)<1e-10)continue;
  for(let t=y0;t<=y1;t++)for(let s=x0;s<=x1;s++){
   const x=left+s/scale-at.x,y=low+t/scale-at.y;
   const a=(x*v.y-y*v.x)/det,b=(u.x*y-u.y*x)/det;
   if(a< -1e-8||b< -1e-8||a+b>1.00000001)continue;
   const idx=t*width+s;
   field[idx]=Math.min(field[idx],side*(at.z+a*u.z+b*v.z));
  }
 }
 return (x:number,y:number)=>{
  const u=(x-left)*scale,v=(y-low)*scale,s=Math.floor(u),t=Math.floor(v);
  if(s<0||t<0||s>=width-1||t>=height-1)return -100;
  const k=t*width+s;
  const a=field[k],b=field[k+1],c=field[k+width],d=field[k+width+1];
  if(Math.max(a,b,c,d)>100)return -100;
  return lerp(lerp(a,b,u-s),lerp(c,d,u-s),v-t);
 };
}

// Mounted centrum heights below the spinal cord. The abdominal side
// of the axis remains clear of the viscera. Only the caudal segment
// beyond the last body cavity receives paired ventral muscle masses.
const axisRows=[
 [-116,15],[-112,15.3],[-100,18.5],[-85,18.9],[-65,19.6],[-45,19.3],
 [-25,18.1],[-5,15.9],[15,13.2],[30,11.9],[45,10.7],[63,8.7],
 [84,5.9],[95,4.1],[105,1.2],[115,-1.4]
];
function axis(x:number){
 let i=0;
 while(i+2<axisRows.length&&axisRows[i+1][0]<x)i++;
 const a=axisRows[i],b=axisRows[i+1];
 return lerp(a[1],b[1],(x-a[0])/(b[0]-a[0]));
}
function trunk(body:T.BufferGeometry,wall:T.BufferGeometry){
 const far=bed(body,2+191*108,-1),near=bed(wall,2*133*51,1);
 const positions:number[]=[],colors:number[]=[],indices:number[]=[];
 const sides=28;
 function lobe(side:number,direction:number,start:number,end:number,count:number){
  const dorsal=direction>0,front=side>0;
  const sense=direction*side;
  const station=(j:number)=>{
   const x=lerp(start,end,j/count),a=axis(x);
   const rear=smooth(x,39,68);
   // Leave the cord and centrum visible in the opening.
   const h0=front?(dorsal?6.68-.36*rear:4.12-.74*rear):1.75-1.44*rear;
   const inner=(h:number)=>1.99+(2.22-.93*smooth(x,46,93))*
    (dorsal?1-smooth(h,2,9):1-smooth(h,1,5.8));
   function outer(h:number){
    const y=a+direction*h,z=far(x,y),w=near(x,y);
    if(z<.25||w<.25)return -100;
    let room=front?w:z;
    // Follow the posterior rib sweep; do not extend across the gut.
    if(!dorsal&&x<55){
     const q=Math.max(-y-8,0);
     const rib=Math.min(17.7-.29*q-.014*q*q,15.2+1.33*(x-34),17.7-.35*Math.max(y,0));
     room=lerp(Math.min(room,rib),room,smooth(x,48,55));
    }
    return room;
   }
   const limit=dorsal?55:Math.min(53,a+9+1.55*(x-34));
   let h1=h0;
   while(h1<limit&&outer(h1)>inner(h1)+1.48)h1+=.32;
   h1-=.95+(!front?(dorsal?.18:.38*smooth(x,66,79)):0);
   return {x,a,h0,h1,inner,outer};
  };
  const xs=Array.from({length:count+1},(_,i)=>station(i));
  const steps=24;
  // Keep the dorsal contour smooth under the rolled edge of the
  // wall. Do not follow the outward turn of its narrow seam.
  for(let pass=0;pass<6;pass++){
   const old=xs.map(s=>s.h1);
   for(let i=1;i<count;i++){
    const avg=.25*(old[i-1]+old[i+1])+.5*old[i];
    xs[i].h1=Math.min(old[i],avg,old[i-1]+1.32,old[i+1]+1.32);
   }
  }
  let roof=xs.map(({outer,h0,h1})=>{
   const row=Array.from({length:steps+1},(_,k)=>outer(lerp(h0,h1,k/steps)));
   for(let k=1;k<=steps;k++)row[k]=Math.min(row[k],row[k-1]);
   for(let k=steps-1;k>=0;k--)row[k]=Math.min(row[k],row[k+1]+(front?.95:1.8)*(h1-h0)/steps);
   return row;
  });
  for(let pass=0;pass<4;pass++){
   const old=roof;
   roof=old.map((row,i)=>row.map((z,k)=>{
    const a=row[Math.max(0,k-1)],b=row[Math.min(steps,k+1)];
    const c=old[Math.max(i-1,0)][k],d=old[Math.min(count,i+1)][k];
    return Math.min(z,(z*4+a+b+c+d)/8);
   }));
  }
  const point=(j:number,theta:number)=>{
   const {x,a,h0,h1,inner}=xs[j];
   const u=Math.min(1,(x-start)/(dorsal?9:7.4),(end-x)/7);
   const taper=Math.sqrt(Math.max(0,u*(2-u)));
   const c=Math.cos(theta),s=Math.sin(theta);
   const radius=taper/Math.pow(Math.abs(c)**5+Math.abs(s)**5,.2);
   const h=lerp(h0,h1,.5+.5*radius*c),y=a+direction*h;
   const k=steps*(h-h0)/(h1-h0),r=Math.max(0,Math.min(steps-1,Math.floor(k)));
   const lo=inner(h),hi=lerp(roof[j][r],roof[j][r+1],k-r)-.72;
   if(h1-h0<.4||hi-lo<.2)throw Error("鲤鱼躯干肌可用空间不足");
   const fold=x+.16*h+4.4*Math.sin(.14*h-.8);
   const w=.5+.5*radius*s;
   const ridge=Math.sin(.625*fold);
   const z=side*lerp(lo,hi,w);
   return [x+.15*radius*Math.sin(theta+.16*x),y,z,92+8*ridge+4*Math.cos(1.48*h-.25*z)] as const;
  };
  type Sample=ReturnType<typeof point>;
  const push=(a:Sample,b=a,t=0)=>{
   const index=positions.length/3;
   positions.push(lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t));
   const value=Math.round(lerp(a[3],b[3],t));
   colors.push(value,value,value,255);
   return index;
  };
  // Resample the perimeter toward equal arc lengths. Near the narrow
  // caudal tip this avoids a run of almost coincident angular samples.
  const ring=(j:number)=>{
   const steps=sides*3;
   const curve=Array.from({length:steps+1},(_,k)=>point(j,k*2*Math.PI/steps));
   const length=[0];
   for(let k=1;k<=steps;k++){
    const a=curve[k-1],b=curve[k];
    length.push(length[k-1]+Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]));
   }
   for(let k=1;k<=steps;k++)length[k]=lerp(length[k]/length[steps],k/steps,.095);
   let low=0;
   for(let i=0;i<sides;i++){
    const q=i/sides;
    while(low+1<steps&&length[low+1]<q)low++;
    push(curve[low],curve[low+1],(q-length[low])/(length[low+1]-length[low]));
   }
  };
  const face=(i:number,j:number,k:number)=>{
   if(sense===1)indices.push(i,j,k);else indices.push(i,k,j);
  };
  const pole=push(point(0,0));
  let last=-1;
  for(let j=1;j<count;j++){
   const base=positions.length/3;
   ring(j);
   for(let k=0;k<sides;k++){
    const b=(k+1)%sides;
    if(last<0)face(pole,base+b,base+k);
    else{
     face(last+k,last+b,base+b);
     face(last+k,base+b,base+k);
    }
   }
   last=base;
  }
  const tip=push(point(count,0));
  for(let k=0;k<sides;k++)face(last+k,last+(k+1)%sides,tip);
 }
 // Deep and near epaxial muscles, then paired caudal hypaxial muscles.
 lobe(-1,1,-113.4,106.4,120);
 lobe(1,1,-111.1,75.7,104);
 lobe(-1,-1,34.2,110,44);
 lobe(1,-1,34.2,90,32);
 const g=new T.BufferGeometry();
 g.setAttribute("position",new T.Float32BufferAttribute(positions,3));
 g.setAttribute("color",new T.Uint8BufferAttribute(colors,4,true));
 g.setIndex(indices);g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();
 return g;
}
// Run once on a new v3 mounted instance, after carpFit(surfaces,2).
// Only the muscle geometry is substituted. Keep the original material,
// catalogue identifier, labels, transform and surface object.
export function carpTrunk(surfaces:readonly Layer[],pose?:(g:T.BufferGeometry)=>void){
 const member=(id:string)=>surfaces.find(s=>s.id==="fish-"+id);
 const muscle=member("muscle"),wall=member("wall")?.geometry,body=member("body")?.geometry;
 if(!muscle||!body||!wall||revision(muscle.geometry)!==2089867039||
    revision(body)!==1808408241||revision(wall)!==1931890111)return false;
 for(const [id,expected] of [["spine",1920373815],["ribs",1990913347],["cord",1243936243]] as const){
  const memberGeometry=member(id)?.geometry;
  if(!memberGeometry||revision(memberGeometry)!==expected)return false;
 }
 // Share only the immutable template. Each mounted mesh owns its arrays.
 const g=(template??=trunk(body,wall)).clone();
 pose?.(g);
 mounted.set(g,[4,g.attributes.position.count,g.index!.count/3,signature(g)]);
 g.addEventListener("dispose",()=>mounted.delete(g));
 const original=muscle.geometry;
 muscle.geometry=g;
 original.dispose();
 return true;
}
// Earcut may emit a long boundary edge instead of two very nearly
// collinear edges. The original cut vertex is still present in the
// component cap. Restore it before tinting or combining components.
// No vertex is moved, welded, invented or borrowed from another part.
export function restoreTrunkRim(cap:T.BufferGeometry){
 const index=cap.index,p=cap.attributes.position,n=cap.attributes.normal;
 if(!index||!p||!n||!p.count||!index.count)return false;
 const used=new Uint8Array(p.count);
 for(let j=0;j<index.count;j++)used[index.getX(j)]=1;
 if(used.every(Boolean))return true;
 const faces=Array.from(index.array);
 const normal=new T.Vector3().fromBufferAttribute(n,0);
 const v=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
 const u=new T.Vector3(),w=new T.Vector3();
 const area=(x:T.Vector3,y:T.Vector3,z:T.Vector3)=>u.subVectors(y,x).cross(w.subVectors(z,x)).dot(normal);
 const next=(i:number)=>i%3===2?i-2:i+1;
 for(let k=0;k<p.count;k++){
  if(used[k])continue;
  const edges=new Map<number,number>();
  for(let j=0;j<faces.length;j++){
   const x=faces[j],y=faces[next(j)],key=Math.min(x,y)*p.count+Math.max(x,y);
   if(edges.has(key))edges.delete(key);else edges.set(key,j);
  }
  v.fromBufferAttribute(p,k);
  let match=-1;
  for(const j of edges.values()){
   const x=faces[j],y=faces[next(j)];
   if(Math.abs(x-k)!==1&&Math.abs(y-k)!==1)continue;
   a.fromBufferAttribute(p,x);b.fromBufferAttribute(p,y);
   u.subVectors(b,a);w.subVectors(v,a);
   const t=w.dot(u)/u.lengthSq();
   if(!(t>0&&t<1))continue;
   const tol=8*2**-23*Math.max(1,v.length(),a.length(),b.length());
   if(w.addScaledVector(u,-t).lengthSq()>tol*tol)continue;
   if(match!==-1)return false;
   match=j;
  }
  if(match===-1)return false;
  const j=next(match),x=faces[match],y=faces[j],z=faces[next(j)];
  a.fromBufferAttribute(p,x);b.fromBufferAttribute(p,y);c.fromBufferAttribute(p,z);
  if(area(a,v,c)>0&&area(v,b,c)>0){
   faces.push(k,y,z);faces[j]=k;
  }else{
   // On a nearly flat ear, use the other diagonal of the adjacent
   // pair. Accept only strictly positive stored triangles.
   const q=new T.Vector3();
   let fixed=false;
   for(let i=0;i<faces.length;i++){
    const first=faces[i]===x&&faces[next(i)]===z;
    const second=faces[i]===z&&faces[next(i)]===y;
    if(!first&&!second)continue;
    const r=faces[next(next(i))];
    q.fromBufferAttribute(p,r);
    if(area(q,a,v)<=0||area(q,v,b)<=0||(first?area(q,b,c):area(q,c,a))<=0)continue;
    faces.splice(match-match%3,3,r,x,k);
    faces.splice(i-i%3,3,r,k,y);
    if(first)faces.push(r,y,z);else faces.push(r,z,x);
    fixed=true;break;
   }
   if(!fixed)return false;
  }
  used[k]=1;
 }
 cap.setIndex(faces);
 return true;
}
