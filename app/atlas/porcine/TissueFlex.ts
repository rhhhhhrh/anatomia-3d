import * as T from "three";
import type {Fragment} from "./Tray";
import type {Surface} from "./serialSection";

type Region={mesh:T.Mesh;original:T.BufferGeometry;display:T.BufferGeometry;affected:Uint32Array};
const V=T.Vector3;
const rigid=new Set(["bone","shell","scale","feather"]);
const hardness=/(?:^|[-_])(?:radius|bones?|teeth|shell|operculum|ribs|spine|skull|beak|claws|humerus|ulna|frame|scaphoid|talus|femur|wax)(?:$|[-_])/;

export function softSurface(part:string,tissue?:string){
 return !hardness.test(part)&&!rigid.has(tissue??"");
}

// A smooth compact warp in native coordinates. Its largest gradient is
// 6/sqrt(5) * (4/5)^2 / R. Limiting travel to .39 R keeps the Jacobian
// positive even at the steepest point, including during relaxation.
export class TissueFlex{
 private rows:Region[]=[];
 private shift=new V();
 private anchor=new V();
 private r2=1;
 private part?:string;
 private owner?:Fragment;
 private returning?:{start:number;from:T.Vector3};
 private stiffness=1;
 get easing(){return !!this.returning}
 get active(){return !!this.owner}
 get radius(){return Math.sqrt(this.r2)}
 get displacement(){return this.shift.length()/this.radius}
 begin(body:Fragment,part:string|undefined,at:T.Vector3){
  this.clear();
  const key=body.deck.assembly?part:undefined;
  if(body.deck.assembly&&!key||!softSurface(key??body.deck.id))return false;
  const meshes:T.Mesh[]=[],box=new T.Box3();
  let cartilage=false;
  for(const m of body.group.children){
   if(!(m instanceof T.Mesh)||!m.visible)continue;
   const surface=m.userData.surface as Surface;
   if(key&&surface.id!==key)continue;
   const tissue=surface.material.userData.tissue;
   if(!softSurface(key??body.deck.id,tissue))continue;
   if(tissue==="cartilage")cartilage=true;
   if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();
   meshes.push(m);box.union(m.geometry.boundingBox!);
  }
  if(box.isEmpty())return false;
  const size=box.getSize(new V());
  const span=Math.max(size.x,size.y,size.z);
  const r=Math.min(.32*span,.94/Math.max(1e-8,body.group.scale.x));
  if(!Number.isFinite(r)||!(r>0)||![at.x,at.y,at.z].every(Number.isFinite))return false;
  this.stiffness=cartilage?.56:1;
  this.r2=r*r;this.anchor.copy(at);
  const probe=new T.Sphere(at,r);
  let nearest=this.r2;
  for(const mesh of meshes){
   const original=mesh.geometry as T.BufferGeometry;
   if(!original.boundingBox!.intersectsSphere(probe))continue;
   const p=original.attributes.position;
   const ids:number[]=[];
   for(let i=0;i<p.count;i++){
    const x=p.getX(i)-at.x,y=p.getY(i)-at.y,z=p.getZ(i)-at.z;
    const d=x*x+y*y+z*z;
    if(d>=this.r2)continue;
    ids.push(i);if(d<nearest)nearest=d;
   }
   if(!ids.length)continue;
   const display=original.clone();
   if(display.boundingSphere)display.boundingSphere.radius+=r;
   if(display.boundingBox)display.boundingBox.expandByScalar(r);
   for(const a of [display.attributes.position,display.attributes.normal])if(a instanceof T.BufferAttribute)a.setUsage(T.DynamicDrawUsage);
   this.rows.push({mesh,original,display,affected:new Uint32Array(ids)});
   mesh.geometry=display;
  }
  if(!this.rows.length||nearest>.58*this.r2){this.clear();return false}
  this.owner=body;this.part=key;
  return true;
 }
 // The original surface remains the source for every render. Duplicate
 // vertices on a section seam get identical offsets without welding UVs.
 move(delta:T.Vector3){
  if(!this.owner||![delta.x,delta.y,delta.z].every(Number.isFinite))return;
  const d=this.shift.copy(delta).clampLength(0,this.radius*.39*this.stiffness);
  const a=this.anchor;
  for(const row of this.rows){
   const {position:p,normal:n}=row.original.attributes;
   const {position:v,normal:nv}=row.display.attributes;
   for(const i of row.affected){
    const px=p.getX(i),py=p.getY(i),pz=p.getZ(i);
    const x=px-a.x,y=py-a.y,z=pz-a.z;
    const q=Math.max(0,1-(x*x+y*y+z*z)/this.r2);
    const fall=q*q*q;
    v.setXYZ(i,px+d.x*fall,py+d.y*fall,pz+d.z*fall);
    if(!n||!nv)continue;
    const nx=n.getX(i),ny=n.getY(i),nz=n.getZ(i);
    const k=-6*q*q/this.r2;
    const dot=(nx*d.x+ny*d.y+nz*d.z)*k/(1+k*(x*d.x+y*d.y+z*d.z));
    const ux=nx-x*dot,uy=ny-y*dot,uz=nz-z*dot;
    const inv=1/Math.sqrt(ux*ux+uy*uy+uz*uz||1);
    nv.setXYZ(i,ux*inv,uy*inv,uz*inv);
   }
   v.needsUpdate=true;if(nv)nv.needsUpdate=true;
  }
 }
 adjust(body:Fragment,part:string|undefined,point:T.Vector3){
  if(this.owner!==body||this.part&&part!==this.part)return point;
  const f=Math.max(0,1-point.distanceToSquared(this.anchor)/this.r2);
  return point.clone().addScaledVector(this.shift,f*f*f);
 }
 release(now:number){
  if(!this.owner||this.displacement<.001){this.clear();return}
  this.returning={start:now,from:this.shift.clone()};
 }
 relax(now:number){
  const q=this.returning;if(!q)return;
  const t=Math.max(0,(now-q.start)/315);
  if(t>=1){this.clear();return}
  this.move(q.from.clone().multiplyScalar((1-t)*(1-t)*(1+2*t)));
 }
 clear(){
  for(const {mesh,display,original} of this.rows){
   if(mesh.geometry===display)mesh.geometry=original;
   display.dispose();
  }
  this.rows.length=0;
  this.returning=undefined;this.owner=undefined;this.part=undefined;
  this.shift.setScalar(0);
 }
}
