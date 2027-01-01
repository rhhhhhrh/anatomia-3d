import * as T from "three";
import {closedSurface} from "./sectionGeometry";
import {trilinear,voxelMask,type Grid3,type ClosedSurface} from "./solidField";
import {surfaceFromField} from "./surfaceFromField";

const V=T.Vector3,{smoothstep:smooth,clamp}=T.MathUtils;
type Domain=Pick<ClosedSurface,"xyz"|"triangles">;

// BodyParts3D groups a cavity cast and the *solid* papillary muscles
// under each of these two selectable IDs. Their surface windings agree.
// Never infer solid vs empty from winding alone, or from a cropped layer.
export function ventricularDomains(id:string,geometry:T.BufferGeometry){
 const left=id==="ventricle-l";
 if(!left&&id!=="ventricle-r")return;
 if(geometry.attributes.position?.count!==(left?1898:2576)||geometry.index?.count!==(left?3318:4336)*3)return;
 const base=closedSurface(geometry);
 if(!base||base.center.distanceToSquared(left?new V(40.505,1217.81,123.215):new V(16.905,1219.235,144.305))>.03)return;
 const {xyz,triangles:t}=base;
 const root=new Int32Array(xyz.length/3).map((_,i)=>i);
 function find(i:number){
  while(root[i]!==i){root[i]=root[root[i]];i=root[i]}
  return i;
 }
 for(let i=0;i<t.length;i+=3){
  const k=find(t[i]);
  root[find(t[i+1])]=k;root[find(t[i+2])]=k;
 }
 const groups=new Map<number,{indices:number[];volume:number}>();
 const a=new V(),b=new V(),c=new V();
 for(let i=0;i<t.length;i+=3){
  const k=find(t[i]);
  let group=groups.get(k);
  if(!group){group={indices:[],volume:0};groups.set(k,group)}
  group.indices.push(t[i],t[i+1],t[i+2]);
  a.fromArray(xyz,t[i]*3).sub(base.center);
  b.fromArray(xyz,t[i+1]*3).sub(base.center);
  c.fromArray(xyz,t[i+2]*3).sub(base.center);
  group.volume+=a.dot(b.cross(c))/6;
 }
 const all=Array.from(groups.values()).sort((a,b)=>b.volume-a.volume);
 // Check the registered constituents before doing any anatomical modelling.
 // The tiny reversed inclusion on the left is below a single grid cell.
 const expected=left?[97938.78,5559.55,5166.48,-.65]:[116972.35,3500.26,2185.6,2034.71];
 if(all.length!==expected.length||all.some(({volume},i)=>Math.abs(volume-expected[i])>.1))return;
 const cast:Domain={xyz,triangles:Uint32Array.from(all[0].indices)};
 const muscle:Domain={xyz,triangles:Uint32Array.from(all.slice(1,left?3:4).flatMap(h=>h.indices))};
 return {cast,muscle,left,center:base.center,half:base.half};
}

// Compute exact nearest-triangle distances just around the two interfaces.
// A centre-to-centre voxel distance would leave steps in the smooth outlets.
// The mask supplies sign only. Overlapping muscle roots remain solid.
function narrowBand(domain:Domain,grid:Grid3,range:number){
 const {nx,ny,nz,step,origin}=grid,slab=nx*ny;
 const inside=voxelMask(domain,grid),d=new Float32Array(inside.length).fill(range*range);
 const {xyz,triangles:t}=domain;
 const face=new T.Triangle(),point=new V(),hit=new V(),n=new V();
 const {a,b,c}=face;
 for(let f=0;f<t.length;f+=3){
  a.fromArray(xyz,t[f]*3).sub(origin);b.fromArray(xyz,t[f+1]*3).sub(origin);c.fromArray(xyz,t[f+2]*3).sub(origin);
  const x0=Math.max(0,Math.ceil((Math.min(a.x,b.x,c.x)-range)/step)),x1=Math.min(nx-1,Math.floor((Math.max(a.x,b.x,c.x)+range)/step));
  const y0=Math.max(0,Math.ceil((Math.min(a.y,b.y,c.y)-range)/step)),y1=Math.min(ny-1,Math.floor((Math.max(a.y,b.y,c.y)+range)/step));
  const z0=Math.max(0,Math.ceil((Math.min(a.z,b.z,c.z)-range)/step)),z1=Math.min(nz-1,Math.floor((Math.max(a.z,b.z,c.z)+range)/step));
  face.getNormal(n);
  const k=n.dot(a);
  for(let z=z0;z<=z1;z++)for(let y=y0;y<=y1;y++){
   const row=y*nx+z*slab,r=(n.y*y+n.z*z)*step-k;
   for(let x=x0;x<=x1;x++){
    const i=row+x,limit=r+n.x*x*step;
    if(limit*limit>=d[i])continue;
    point.set(x*step,y*step,z*step);
    face.closestPointToPoint(point,hit);
    const q=hit.distanceToSquared(point);
    if(q<d[i])d[i]=q;
   }
  }
 }
 for(let i=0;i<d.length;i++)d[i]=(inside[i]?1:-1)*Math.sqrt(d[i]);
 return d;
}

// Build a periodic chart in the long direction of the chamber. The crests
// are created in specimen units before meshing, so a grazing cut, a window
// sample and an axial section all inherit exactly the same folds.
const tau=2*Math.PI;
function ridges(left:boolean){
 const pole=left?new V(61,1191,141):new V(30,1183,153);
 const axis=(left?new V(23,1237,111):new V(6,1234,139)).sub(pole).normalize();
 const u=new V(axis.y,-axis.x,0).normalize(),v=new V().crossVectors(axis,u);
 const count=left?18:16;
 const p=new V();
 const seed=(i:number)=>{const h=Math.imul(i^0x12359,0x9e3779b1);return (Math.imul(h^(h>>>16),0x85ebca6b)>>>0)/4294967296};
 const nodes=Array.from({length:count*14},(_,i)=>({
  x:.09+.82*seed(3*i+9),y:.126+.748*seed(3*i+13),weight:.4+.82*seed(3*i+2),
 }));
 return (x:number,y:number,z:number)=>{
  p.set(x,y,z).sub(pole);
  const h=p.dot(axis),a=p.dot(u),b=p.dot(v),r=Math.sqrt(a*a+b*b);
  // Soften only where the registered outlet narrows. The opposite
  // side can still carry low crests at the same slice height.
  const dx=x-(left?18.9:24.8),dy=y-(left?1244.2:1255.1),dz=z-(left?118.6:143.6);
  const outflow=smooth(dx*dx+.67*dy*dy+dz*dz,168,889);
  const gate=smooth(r,2,10)*(1-smooth(h,left?41:45,left?78:77))*
   (1-smooth(y,left?1224:1227,left?1250:1254))*(.08+.92*outflow);
  if(gate===0)return 0;
  const twist=.0031*h+.046*Math.sin(.092*h+.02*z)+.013*Math.sin(.421*h+.111*x);
  const q=(Math.atan2(b,a)/tau+1.5+twist)*count+.157*Math.sin(.425*a+.274*b+.113*h);
  const s=5+h/15+.184*Math.sin(.15*a-.115*b+.084*h)+.086*Math.sin(.344*b+.175*h);
  const iq=Math.floor(q),is=Math.floor(s);
  let first=9,second=9,sum=0,weight=0;
  for(let j=is-1;j<=is+1;j++)for(let i=iq-1;i<=iq+1;i++){
   const site=nodes[(i+count)%count+((j+14)%14)*count];
   const dx=q-i-site.x,dy=s-j-site.y,d=dx*dx+dy*dy;
   const w=Math.max(0,1-d);
   weight+=w*w;sum+=site.weight*w*w;
   if(d<first){second=first;first=d}
   else if(d<second)second=d;
  }
  const variation=.5+.28*Math.sin(a*.229+b*.159-.353*h)+.22*Math.sin(.477*a+.13*b+.091*h);
  const size=(sum+.14)/(weight+.18),edge=Math.sqrt(second)-Math.sqrt(first);
  const crown=1-smooth(edge,.018,.205+.147*variation+.062*size);
  const satellite=1-smooth(Math.abs(edge-.44),.0,.193);
  return gate*((left?1.79:2.05)*crown*(.53+.54*variation)*size+.265*satellite*variation+.18);
 };
}

// Keep the original valve and cord shapes from the same registered
// package. Only their intersection with a chamber affects its lining.
const seats=[
 ["mitral",6612,34134,37.29,1217.76,113.53],
 ["tricuspid",9602,52836,4.21,1212.56,134.94],
 ["aortic-valve",1249,6450,19.03,1244.24,118.63],
 ["pulmonary-valve",2050,10914,24.84,1255.09,143.59],
] as const;
type Inserts=Record<string,T.BufferGeometry>;
function valveField(left:boolean,inserts:Inserts,grid:Grid3){
 let leaf:Float32Array|undefined;
 for(let j=left?0:1;j<seats.length;j+=2){
  const [key,count,size,x,y,z]=seats[j],g=inserts[key];
  if(g?.attributes.position?.count!==count||g.index?.count!==size)continue;
  const solid=closedSurface(g);
  if(!solid||solid.center.distanceToSquared(new V(x,y,z))>.03)continue;
  const sample=narrowBand(solid,grid,2.17);
  if(!leaf)leaf=sample;
  else for(let i=0;i<sample.length;i++)leaf[i]=Math.max(leaf[i],sample[i]);
 }
 return leaf;
}

// Recesses on the far side of a valve are intentional. Remove only
// solid islands that fail to connect to the wall through any voxel face.
// The padded grid boundary is entirely solid, so wrapping an exterior
// edge in a flat row cannot join separate interior components.
function seatSolids(field:Float32Array,{step,nx,ny}:Grid3){
 const slab=nx*ny,n=field.length;
 const queue=new Int32Array(n),seen=new Uint8Array(n);
 let size=0;
 function offer(i:number){
  if(i>=0&&i<n&&!seen[i]&&field[i]<=0){seen[i]=1;queue[size++]=i}
 }
 offer(0);
 for(let j=0;j<size;j++){
  const k=queue[j];
  offer(k-1);offer(k+1);offer(k-nx);offer(k+nx);offer(k-slab);offer(k+slab);
 }
 for(let i=0;i<n;i++)if(!seen[i]&&field[i]<=0)field[i]=.23*step;
}

function buildLumen(domain:NonNullable<ReturnType<typeof ventricularDomains>>,grid:Grid3,inserts:Inserts){
 const leaf=valveField(domain.left,inserts,grid);
 const {nx,ny,nz,step,origin}=grid,relief=ridges(domain.left);
 const wall=narrowBand(domain.cast,grid,4.8);
 const papillary=narrowBand(domain.muscle,grid,3.8);
 const field=new Float32Array(wall.length);
 let i=0;
 for(let z=0;z<nz;z++)for(let y=0;y<ny;y++)for(let x=0;x<nx;x++,i++){
  const a=wall[i],b=-papillary[i];
  if(a< -1.7||b< -1.7||a>4.2&&b>2&&(!leaf||leaf[i]< -1.8)){field[i]=Math.min(a,b);continue}
  const X=x*step+origin.x,Y=y*step+origin.y,Z=z*step+origin.z;
  const sculpt=relief(X,Y,Z),lining=a-sculpt;
  const radial=domain.left?1.13*X-.79*Z+.103*Y:.57*X+1.17*Y-.63*Z;
  const groove=.5+.5*Math.sin(radial+.85*Math.sin(.49*X+.36*Y+.271*Z));
  const shaft=b-.27*sculpt-(.141+.34*(1-smooth(a,.55,4.1)))*groove;
  // A soft, continuous junction at the foot, never two surfaces occupying
  // one point. Leave the tip at its registered location inside the cast.
  const t=Math.max(0,1-Math.abs(lining-shaft)/2.38);
  let value=Math.min(lining,shaft)-.595*t*t;
  if(leaf){
   // A small conservative allowance keeps fine cords present on both
   // grids, without turning the pressure junction into a thick ribbon.
   const insert=-leaf[i]-.236*step;
   const root=Math.max(0,1-Math.abs(value-insert)/.81);
   value=Math.min(value,insert)-.2025*root*root;
  }
  field[i]=value;
 }
 if(leaf)seatSolids(field,grid);
 // A single positive sample at the edge of a papillary base can form
 // a closed six-vertex bubble. It has no face-connected path to the lumen.
 const layer=nx*ny;
 for(let j=layer;j<field.length-layer;j++){
  if(field[j]>0&&field[j-1]<=0&&field[j+1]<=0&&field[j-nx]<=0&&field[j+nx]<=0&&field[j-layer]<=0&&field[j+layer]<=0)
   field[j]=-step*.125;
 }
 return {field,wall,papillary,leaf};
}

function liningColour(g:T.BufferGeometry,domain:ReturnType<typeof buildLumen>,grid:Grid3){
 const sample=trilinear(domain.field,grid,-2),wall=trilinear(domain.wall,grid,0),stalk=trilinear(domain.papillary,grid,-3.8);
 const leaf=domain.leaf&&trilinear(domain.leaf,grid,-2.17);
 const p=g.attributes.position,colour=new Float32Array(p.count*3);
 const fleck=leaf?new Uint8Array(p.count):undefined;
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
  const near=sample(x+2.6,y,z)+sample(x-2.6,y,z)+sample(x,y+2.6,z)+sample(x,y-2.6,z)+sample(x,y,z+2.6)+sample(x,y,z-2.6);
  const visible=clamp(.92+.086*near,.49,1.32);
  const tip=smooth(stalk(x,y,z),-1.6,-.38),high=smooth(wall(x,y,z),.35,1.78);
  const pearl=visible*high*(.73+.27*tip);
  const leaflet=leaf?smooth(leaf(x,y,z),-1.38,-.31):0;
  const cusp=leaflet*visible;
  if(fleck)fleck[i]=Math.round(255*leaflet);
  colour[3*i]=.946*visible+.009*pearl+.36*cusp;
  colour[3*i+1]=.865*visible+.169*pearl+1.46*cusp;
  colour[3*i+2]=.864*visible+.161*pearl+1.37*cusp;
 }
 g.setAttribute("color",new T.BufferAttribute(colour,3));
 if(fleck)g.setAttribute("valveSeat",new T.BufferAttribute(fleck,1,true));
}

export function ventricularLining(id:string,geometry:T.BufferGeometry,compact:boolean,inserts:Inserts={}){
 const domain=ventricularDomains(id,geometry);
 if(!domain)return;
 const {center,half}=domain;
 const step=inserts[domain.left?"mitral":"tricuspid"]?(compact?1.24:.777):(compact?1.51:.985);
 const origin=center.clone().sub(half).addScaledVector(new V(-3.17,-3.31,-3.22),step);
 const grid={step,origin,nx:Math.ceil(2*half.x/step)+8,ny:Math.ceil(2*half.y/step)+8,nz:Math.ceil(2*half.z/step)+8};
 const model=buildLumen(domain,grid,inserts);
 // Cord thickness approaches a sample in the compact grid. Relax the
 // fine shell with alternating smoothing and inflation before the contours
 // or colour masks are derived. All other organ meshes keep their budget.
 const weights=model.leaf?[.47,-.36,.47,-.36,.45,-.29,.38,-.31]:undefined;
 const shell=surfaceFromField(model.field,grid,true,weights);
 if(!shell)return;
 liningColour(shell,model,grid);
 return shell;
}
