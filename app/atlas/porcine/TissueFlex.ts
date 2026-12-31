import * as T from "three";
import type {Fragment} from "./Tray";
import type {Surface} from "./serialSection";

type Region={mesh:T.Mesh;original:T.BufferGeometry;display:T.BufferGeometry;affected:Uint32Array};
type Grip={across:T.Vector3;sight:T.Vector3;surface:T.Mesh};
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
 private joined?:string;
 private owner?:Fragment;
 private returning?:{start:number;from:T.Vector3};
 private stiffness=1;
 private grip?:{axis:T.Vector3;out:T.Vector3;size:number};
 private pressure=0;
 private gradient=new V();
 get easing(){return !!this.returning}
 get active(){return !!this.owner}
 get radius(){return Math.sqrt(this.r2)}
 get displacement(){return this.shift.length()/this.radius}
 begin(body:Fragment,part:string|undefined,at:T.Vector3,jaws?:Grip){
  this.clear();
  const key=body.deck.assembly?part:undefined;
  if(body.deck.assembly&&!key||!softSurface(key??body.deck.id))return false;
  // These two pickable shells are one continuous outer surface while
  // mounted. Apply one displacement field in their shared native frame.
  const pair=body.deck.id==="frog"?(key==="frog-wall"?"frog-skin":key==="frog-skin"?"frog-wall":undefined):undefined;
  const meshes:T.Mesh[]=[],box=new T.Box3();
  let cartilage=false;
  for(const m of body.group.children){
   if(!(m instanceof T.Mesh)||!m.visible)continue;
   const surface=m.userData.surface as Surface;
   if(key&&surface.id!==key&&(!pair||surface.id!==pair))continue;
   const tissue=surface.material.userData.tissue;
   if(!softSurface(key??body.deck.id,tissue))continue;
   if((!pair||surface.id!==pair)&&tissue==="cartilage")cartilage=true;
   if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();
   meshes.push(m);
   if(!pair||surface.id!==pair)box.union(m.geometry.boundingBox!);
  }
  if(box.isEmpty())return false;
  const size=box.getSize(new V());
  const span=Math.max(size.x,size.y,size.z);
  const r=Math.min(.32*span,.94/Math.max(1e-8,body.group.scale.x));
  if(!Number.isFinite(r)||!(r>0)||![at.x,at.y,at.z].every(Number.isFinite))return false;
  this.stiffness=cartilage?.56:1;
  this.r2=r*r;this.anchor.copy(at);
  const probe=new T.Sphere(at,r);
  let nearest=this.r2,bestNormal=this.r2;
  const out=new V();
  for(const mesh of meshes){
   const sibling=!!pair&&mesh.userData.surface.id===pair;
   const original=mesh.geometry as T.BufferGeometry;
   if(!original.boundingBox!.intersectsSphere(probe))continue;
   const p=original.attributes.position;
   const ids:number[]=[];
   for(let i=0;i<p.count;i++){
    const x=p.getX(i)-at.x,y=p.getY(i)-at.y,z=p.getZ(i)-at.z;
    const d=x*x+y*y+z*z;
    if(d>=this.r2)continue;
    ids.push(i);if(!sibling&&d<nearest)nearest=d;
    if(jaws?.surface===mesh&&d<bestNormal&&original.attributes.normal){
     out.fromBufferAttribute(original.attributes.normal,i);
     bestNormal=d;
    }
   }
   if(!ids.length)continue;
   const display=original.clone();
   if(sibling)this.joined=pair;
   // Keep three-dimensional surface grain in rest coordinates while the
   // mesh stretches. Only the display clone owns this optional attribute.
   if((mesh.material as T.Material).userData?.nativeGrain){
    const rest=new T.BufferAttribute(new Float32Array(4*p.count),4);
    for(const i of ids)rest.setXYZW(i,p.getX(i),p.getY(i),p.getZ(i),-1);
    display.setAttribute("benchRest",rest);
   }
   if(display.boundingSphere)display.boundingSphere.radius+=r;
   if(display.boundingBox)display.boundingBox.expandByScalar(r);
   for(const a of [display.attributes.position,display.attributes.normal])if(a instanceof T.BufferAttribute)a.setUsage(T.DynamicDrawUsage);
   this.rows.push({mesh,original,display,affected:new Uint32Array(ids)});
   mesh.geometry=display;
  }
  if(!this.rows.length||nearest>.58*this.r2){this.clear();return false}
  if(jaws&&Number.isFinite(jaws.sight.lengthSq())&&jaws.sight.lengthSq()>1e-14){
   const view=jaws.sight.clone().normalize();
   out.normalize();
   if(!(Math.abs(out.dot(view))>.05))out.copy(view);
   if(out.dot(view)<0)out.negate();
   const axis=jaws.across.clone().projectOnPlane(out),width=axis.length();
   if(Number.isFinite(width)&&width>r*1e-6){
    // Spread strain over nearby vertices even on a coarse surface.
    const size=T.MathUtils.clamp(width*2.4,.23*r,.58*r);
    this.grip={axis:axis.normalize(),out,size};
   }
  }
  this.owner=body;this.part=key;
  return true;
 }
 // A rank-one step x -> x + axis*f(x) carries a normal by the
 // inverse transpose. Do it before each step at its own input point.
 private carry(n:T.Vector3,axis:T.Vector3){
  const g=this.gradient;
  n.addScaledVector(g,-n.dot(axis)/(1+g.dot(axis)));
 }
 private shape(p:T.Vector3,n?:T.Vector3){
  const jaw=this.grip,g=this.gradient;
  p.sub(this.anchor);
  if(jaw&&this.pressure>0){
   const {size:s,axis:j,out}=jaw;
   const r=1/(s*s),t=1-p.lengthSq()*r;
   if(t>0){
    // Squeeze across the two tips. The determinant stays >= 1-k.
    const k=.365*this.pressure,a=j.dot(p),tt=t*t;
    if(n){
     g.copy(p).multiplyScalar(6*k*r*a*tt).addScaledVector(j,-k*t*tt);
     this.carry(n,j);
    }
    p.addScaledVector(j,-k*a*t*tt);
    // A pair of shallow impressions, zero at the hinge of the fold.
    // Out is perpendicular to j. The negative directional derivative
    // is bounded by 6*.88*max(x^3*(1-x^2)^2), less than .49.
    const b=j.dot(p),u=Math.max(0,1-p.lengthSq()*r);
    const m=.88*this.pressure/s,uu=u*u;
    if(n){
     g.copy(p).multiplyScalar(6*m*b*b*r*uu).addScaledVector(j,-2*m*b*u*uu);
     this.carry(n,out);
    }
    p.addScaledVector(out,-m*b*b*u*uu);
   }
  }
  const q=Math.max(0,1-p.lengthSq()/this.r2);
  if(n){
   g.copy(p).multiplyScalar(-6*q*q/this.r2);
   this.carry(n,this.shift);n.normalize();
  }
  return p.addScaledVector(this.shift,q*q*q).add(this.anchor);
 }
 // Positions and marks share the same native deformation. Duplicate
 // vertices on a section seam get identical offsets without welding UVs.
 move(delta:T.Vector3){
  if(!this.owner||![delta.x,delta.y,delta.z].every(Number.isFinite))return;
  this.shift.copy(delta).clampLength(0,this.radius*.39*this.stiffness);
  this.pressure=T.MathUtils.smoothstep(this.displacement,0,.125)*this.stiffness;
  const pos=new V(),nor=new V();
  for(const row of this.rows){
   const {position:p,normal:n}=row.original.attributes;
   const {position:v,normal:nv}=row.display.attributes;
   for(const i of row.affected){
    this.shape(pos.fromBufferAttribute(p,i),n&&nv?nor.fromBufferAttribute(n,i):undefined);
    v.setXYZ(i,pos.x,pos.y,pos.z);
    if(n&&nv)nv.setXYZ(i,nor.x,nor.y,nor.z);
   }
   v.needsUpdate=true;if(nv)nv.needsUpdate=true;
  }
 }
 adjust(body:Fragment,part:string|undefined,point:T.Vector3){
  if(this.owner!==body||this.part&&part!==this.part&&(!this.joined||part!==this.joined)||point.distanceToSquared(this.anchor)>=this.r2)return point;
  return this.shape(point.clone());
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
  this.returning=undefined;this.owner=undefined;this.part=undefined;this.joined=undefined;
  this.shift.setScalar(0);this.grip=undefined;this.pressure=0;
 }
}
