import {lineFor} from "./bilateralCatalog";
import * as T from "three";
import type {Fragment} from "./Tray";
import type {Surface} from "./serialSection";
import {canSection} from "./assemblyCatalog";
import {softSurface} from "./TissueFlex";

type Tool="scalpel"|"scissors";
// Scales remain rigid for a forceps grip. A blade can nevertheless
// depress the underlying flexible bed on the mounted side of the fish.
export function compliantBed(part:string,tissue?:string){
 return !!lineFor(part)&&tissue==="scale"||softSurface(part,tissue);
}
type Attribute=T.BufferAttribute|T.InterleavedBufferAttribute;
const finite=(v:T.Vector3)=>Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);
const buffer=(a:Attribute)=>a instanceof T.InterleavedBufferAttribute?a.data:a;

// Index native positions, not displayed ones. CSR cell ranges retain every
// seam duplicate. The cell size never drops below one sixteenth of the
// largest extent, even for a small tool on a very long or thin specimen.
class Grid{
 readonly offsets:Uint32Array;
 readonly ids:Uint32Array;
 readonly inv:number;
 readonly nx:number;
 readonly ny:number;
 readonly nz:number;
 readonly version:number;
 constructor(readonly p:Attribute,readonly box:T.Box3,radius:number,cells:Uint32Array){
  this.version=buffer(p).version;
  const size=box.getSize(new T.Vector3());
  const inv=this.inv=1/Math.max(radius,Math.max(size.x,size.y,size.z)/16);
  const nx=this.nx=1+Math.floor(size.x*inv);
  const ny=this.ny=1+Math.floor(size.y*inv);
  const nz=this.nz=1+Math.floor(size.z*inv);
  const counts=this.offsets=new Uint32Array(nx*ny*nz+1);
  const ids=this.ids=new Uint32Array(p.count);
  const min=box.min;
  // Borrow the patch scratch array for the first pass. Scan positions
  // only once; no sorting or per-cell lists during subsequent motion.
  for(let i=0;i<p.count;i++){
   const cell=Math.floor((p.getX(i)-min.x)*inv)
    +nx*(Math.floor((p.getY(i)-min.y)*inv)+ny*Math.floor((p.getZ(i)-min.z)*inv));
   counts[cell]++;cells[i]=cell;
  }
  for(let k=1;k<counts.length;k++)counts[k]+=counts[k-1];
  for(let i=p.count-1;i>=0;i--)ids[--counts[cells[i]]]=i;
 }
}

type Patch={
 mesh:T.Mesh;source:T.BufferGeometry;box:T.Box3;
 display?:T.BufferGeometry;grid?:Grid;indices?:Uint32Array;
 count:number;lo:number;hi:number;swapped:boolean;
};

// A move may occur before a queued draw. Merge the two changed ranges;
// never invalidate the old patch without uploading its restored values.
function dirty(a:Attribute,lo:number,hi:number){
 const target=buffer(a);
 if(target instanceof T.BufferAttribute){
  const start=lo*a.itemSize,end=(hi+1)*a.itemSize;
  const q=target.updateRanges[0];
  if(q){
   const stop=Math.max(end,q.start+q.count);
   q.start=Math.min(q.start,start);q.count=stop-q.start;
  }else target.addUpdateRange(start,end-start);
 }
 target.needsUpdate=true;
}

// A visual contact only: our meshes temporarily replace the draw geometry.
// Native Surface records, clipping inputs, body transforms and history are
// never changed. Only one foreground body/part/tool owns a contact at once.
export class SurfacePress{
 private grids=new WeakMap<T.BufferGeometry,Grid>();
 private rows:Patch[]=[];
 private owner?:Fragment;
 private part?:string;
 private tool?:Tool;
 private centre=new T.Vector3();
 private axis=new T.Vector3();
 private radius=0;
 private invR2=0;
 private depth=0;
 private amount=0;
 private returning?:number;
 private reading=false;
 get active(){return !!this.owner}
 get easing(){return this.returning!==undefined}

 private prepare(body:Fragment,part:string|undefined,tool:Tool){
  if(!body.group.visible||!softSurface(body.deck.id)||part&&!softSurface(part))return false;
  if(body.deck.assembly&&(!part||!canSection(part,body.deck.carpRevision)||!body.parts.includes(part)))return false;
  const extent=new T.Box3();
  let stiff=false;
  for(const mesh of body.group.children){
   if(!(mesh instanceof T.Mesh)||!mesh.visible)continue;
   const s=mesh.userData.surface as Surface|undefined;
   if(!s||s.id!==part||mesh.geometry!==s.geometry)continue;
   const tissue=s.material.userData.tissue;
   if(!compliantBed(part??body.deck.id,tissue))continue;
   const source=s.geometry;
   const p=source.attributes.position;
   if(!p?.count)continue;
   // The original bounds are shared with the rest of the bench.
   if(!source.boundingBox)source.computeBoundingBox();
   const box=source.boundingBox!;
   if(box.isEmpty()||!finite(box.min)||!finite(box.max))continue;
   extent.union(box);
   if(tissue==="cartilage"||tissue==="scale")stiff=true;
   this.rows.push({mesh,source,box,count:0,lo:p.count,hi:-1,swapped:false});
  }
  const size=extent.getSize(new T.Vector3());
  const span=Math.max(size.x,size.y,size.z),scale=Math.abs(body.group.scale.x);
  const blade=tool==="scalpel";
  const r=Math.min(span*(blade?.18:.215),(blade?.34:.41)/scale);
  if(!(scale>0)||!Number.isFinite(r)||r<=1e-8){this.clear();return false}
  this.radius=r;this.invR2=1/(r*r);
  this.depth=r*(blade?.138:.103)*(stiff?.53:1);
  this.owner=body;this.part=part;this.tool=tool;
  return true;
 }

 private select(row:Patch){
  const p=row.source.attributes.position;
  const indices=row.indices??=new Uint32Array(p.count);
  let grid=row.grid??this.grids.get(row.source);
  if(!grid||grid.p!==p||grid.version!==buffer(p).version||grid.box!==row.box){
   grid=new Grid(p,row.box,this.radius,indices);
   this.grids.set(row.source,grid);
  }
  row.grid=grid;
  const {nx,ny,nz,box:{min},inv,offsets,ids}=grid;
  const {x,y,z}=this.centre,d=this.axis,r=this.radius;
  const x0=Math.max(0,Math.floor((x-min.x-r)*inv)),x1=Math.min(nx-1,Math.floor((x-min.x+r)*inv));
  const y0=Math.max(0,Math.floor((y-min.y-r)*inv)),y1=Math.min(ny-1,Math.floor((y-min.y+r)*inv));
  const z0=Math.max(0,Math.floor((z-min.z-r)*inv)),z1=Math.min(nz-1,Math.floor((z-min.z+r)*inv));
  let nearest=1;
  for(let k=z0;k<=z1;k++)for(let j=y0;j<=y1;j++){
   const base=nx*(j+ny*k);
   for(let t=offsets[base+x0],end=offsets[base+x1+1];t<end;t++){
    const i=ids[t],u=p.getX(i)-x,v=p.getY(i)-y,w=p.getZ(i)-z;
    const along=u*d.x+v*d.y+w*d.z;
    const q=(u*u+v*v+w*w+.75*along*along)*this.invR2;
    if(!(q<1))continue;
    indices[row.count++]=i;
    if(q<nearest)nearest=q;
    if(i<row.lo)row.lo=i;
    if(i>row.hi)row.hi=i;
   }
  }
  return nearest;
 }

 private reset(row:Patch){
  row.lo=row.source.attributes.position.count;row.hi=-1;
  if(!row.count||!row.display)return;
  const {position:p,normal:n}=row.source.attributes;
  const {position:v,normal:nv}=row.display.attributes;
  for(let j=0;j<row.count;j++){
   const i=row.indices![j];
   v.setXYZ(i,p.getX(i),p.getY(i),p.getZ(i));
   if(n&&nv)nv.setXYZ(i,n.getX(i),n.getY(i),n.getZ(i));
   if(i<row.lo)row.lo=i;
   if(i>row.hi)row.hi=i;
  }
  row.count=0;
 }

 // Ellipsoidal C2 kernel. There is a slight lifted shoulder just outside
 // the indentation. Its bounded derivative and depth < .14 R keep the
 // warp orientation positive. Normals use its inverse transpose directly.
 private draw(row:Patch){
  if(row.hi<row.lo)return;
  if(!row.display){
   const display=row.display=row.source.clone();
   display.boundingBox?.expandByScalar(this.depth);
   // A conservative box-derived sphere avoids an extra full vertex pass.
   if(!display.boundingSphere)display.boundingSphere=row.box.getBoundingSphere(new T.Sphere());
   display.boundingSphere.radius+=this.depth;
   for(const a of [display.attributes.position,display.attributes.normal])if(a)buffer(a).setUsage(T.DynamicDrawUsage);
   row.mesh.geometry=display;
  }
  const {position:p,normal:n}=row.source.attributes;
  const {position:v,normal:nv}=row.display.attributes;
  const c=this.centre,d=this.axis;
  for(let j=0;j<row.count;j++){
   const i=row.indices![j];
   const px=p.getX(i),py=p.getY(i),pz=p.getZ(i);
   const x=px-c.x,y=py-c.y,z=pz-c.z;
   const along=x*d.x+y*d.y+z*d.z;
   const q=(x*x+y*y+z*z+.75*along*along)*this.invR2;
   const t=1-q,f=this.amount*t*t*t*(1-2.1*q);
   v.setXYZ(i,px+d.x*f,py+d.y*f,pz+d.z*f);
   if(!n||!nv)continue;
   const nx=n.getX(i),ny=n.getY(i),nz=n.getZ(i);
   const k=2*this.amount*t*t*(8.4*q-5.1)*this.invR2;
   const a=k*(nx*d.x+ny*d.y+nz*d.z)/(1+k*1.75*along);
   const u=nx-a*(x+.75*along*d.x),b=ny-a*(y+.75*along*d.y),w=nz-a*(z+.75*along*d.z);
   const inv=1/Math.sqrt(u*u+b*b+w*w||1);
   nv.setXYZ(i,u*inv,b*inv,w*inv);
  }
  dirty(v,row.lo,row.hi);
  if(nv)dirty(nv,row.lo,row.hi);
 }

 touch(body:Fragment,part:string|undefined,at:T.Vector3,direction:T.Vector3,tool:Tool){
  if(this.reading||!finite(at)||!finite(direction))return false;
  const length=direction.length();
  if(!(length>1e-8)||!Number.isFinite(length))return false;
  if(this.easing)this.clear();
  if(this.owner){
   if(this.owner!==body||this.part!==part||this.tool!==tool)return false;
  }else if(!this.prepare(body,part,tool))return false;
  this.centre.copy(at);this.axis.copy(direction).multiplyScalar(1/length);
  this.amount=this.depth;
  let nearest=1;
  for(const row of this.rows){
   if(!body.group.visible||!row.mesh.visible||row.mesh.geometry!==(row.display??row.source)){
    this.clear();return false;
   }
   this.reset(row);
   if(row.box.distanceToPoint(at)<=this.radius)nearest=Math.min(nearest,this.select(row));
  }
  if(nearest>.47){this.clear();return false}
  for(const row of this.rows)this.draw(row);
  return true;
 }

 adjust(body:Fragment,part:string|undefined,at:T.Vector3){
  // Non-assembly annotations are stored without a member id.
  if(body!==this.owner||(part!==undefined||body.deck.assembly)&&part!==this.part)return at;
  const d=this.axis,c=this.centre,x=at.x-c.x,y=at.y-c.y,z=at.z-c.z;
  const along=x*d.x+y*d.y+z*d.z;
  const q=(x*x+y*y+z*z+.75*along*along)*this.invR2;
  if(!(q<1))return at;
  const t=1-q;
  return at.clone().addScaledVector(d,this.amount*t*t*t*(1-2.1*q));
 }

 // Synchronous ray queries must see the unpressed specimen. Nested reads
 // and exceptions are safe, including a clear from within a callback.
 rest<R>(callback:()=>R):R{
  if(!this.active||this.reading)return callback();
  this.reading=true;
  try{
   for(const row of this.rows)if(row.display&&row.mesh.geometry===row.display){
    row.swapped=true;row.mesh.geometry=row.source;
   }
   return callback();
  }finally{
   for(const row of this.rows)if(row.swapped){
    if(row.display&&row.mesh.geometry===row.source)row.mesh.geometry=row.display;
    row.swapped=false;
   }
   this.reading=false;
  }
 }

 release(now:number){
  if(!Number.isFinite(now)){this.clear();return}
  if(this.active&&!this.easing)this.returning=now;
 }
 relax(now:number){
  if(this.returning===undefined)return;
  const t=Math.max(0,(now-this.returning)/210);
  if(!(t<1)){this.clear();return}
  this.amount=this.depth*(1-t)*(1-t)*(1+2*t);
  for(const row of this.rows)if(row.count)this.draw(row);
 }
 clear(){
  for(const row of this.rows)if(row.display){
   if(row.mesh.geometry===row.display)row.mesh.geometry=row.source;
   row.display.dispose();
  }
  this.rows.length=0;
  this.owner=undefined;this.part=undefined;this.tool=undefined;
  this.returning=undefined;this.amount=0;
 }
}
