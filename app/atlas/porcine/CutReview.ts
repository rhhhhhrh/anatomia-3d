import {MovingContact} from "./MovingContact";
import * as T from "three";
import {Fragment,bounds,type Location,type Branch,type Mark} from "./Tray";
import type {Surface} from "./serialSection";
import type {HeldView} from "./HeldView";
import {holdPair} from "./pairedSupport";
import {rollingEdge,rollIntoHand,type RollingEdge} from "./pairedRoll";

const V=T.Vector3,Q=T.Quaternion,clamp=T.MathUtils.clamp;
const smooth=(t:number)=>{const q=clamp(t,0,1);return q*q*(3-2*q)};
type Relic={body:Fragment;order:Branch[]};
type Match={part?:string;loose:Relic[];base:Relic[];slice?:Relic;axis:T.Vector3;depth:number};
function sameCut(a:Branch,b:Branch){
 // A branch and its descendants retain the same reconstructed sweep.
 if(a.curve||b.curve)return a.curve===b.curve;
 return a.planes.length===b.planes.length&&a.planes.every((p,j)=>{
  const q=b.planes[j];
  return Math.abs(p.constant-q.constant)<1e-6&&p.normal.distanceToSquared(q.normal)<1e-12;
 });
}
// Accept a split only if both branches are still completely represented.
// Pieces can be separated, recut or reloaded independently. A same-named
// second specimen must never fill in a discarded piece of the first one.
function covered(rows:Relic[],at:number):boolean{
 if(!rows.length||at>80)return false;
 if(rows.some(r=>!r.order[at]))return rows.length===1;
 const first=rows[0].order[at];
 if(!rows.every(r=>sameCut(r.order[at],first)))return false;
 return covered(rows.filter(r=>r.order[at].inside),at+1)&&covered(rows.filter(r=>!r.order[at].inside),at+1);
}

// A thin section is stored as two adjacent parallel planes and three
// leaf routes. Recognise the geometry, even in older saved sessions with
// no tool id. Never attach an unrelated first cut to a later recut.
function triple(rows:Relic[],path:Branch[],depth:number,part?:string):Match|undefined{
 if(depth<0||path.length<=depth||path[depth].planes.length!==1)return;
 const side=rows.filter(r=>r.order.length>depth&&path.slice(0,depth+1).every((step,i)=>
  sameCut(step,r.order[i])&&(i===depth||step.inside===r.order[i].inside)));
 if(side.length!==3||!covered(side,depth))return;
 const base=side.filter(r=>!r.order[depth].inside),lift=side.filter(r=>r.order[depth].inside);
 if(base.length!==1||lift.length!==2||lift.some(r=>r.order.length!==depth+2))return;
 const upper=lift.find(r=>r.order[depth+1].inside),slice=lift.find(r=>!r.order[depth+1].inside);
 if(!upper||!slice||slice.order[depth+1].planes.length!==1)return;
 const a=path[depth].planes[0],b=slice.order[depth+1].planes[0];
 if(a.normal.distanceToSquared(b.normal)>1e-12||a.constant-b.constant<=1e-6)return;
 return {part,depth,base,slice,loose:[upper],axis:a.normal.clone().normalize()};
}

export function matchingCut(source:Fragment,items:Location[],desired?:string):Match|undefined{
 if(!source.edited)return;
 const keys=source.records.size?[...source.records.keys()].reverse():[source.parts[0]];
 if(desired&&keys.includes(desired))keys.sort((a,b)=>Number(b===desired)-Number(a===desired));
 for(const part of keys){
  const rows:Relic[]=[];
  for(const {body} of items){
   if(body.deck!==source.deck||!body.edited||part&&!body.parts.includes(part))continue;
   const order=part&&body.records.size?body.records.get(part)?.route:body.route;
   if(order?.length)rows.push({body,order});
  }
  const current=rows.find(r=>r.body===source);if(!current)continue;
  const path=current.order;
  const three=triple(rows,path,path.length-2,part)??triple(rows,path,path.length-1,part);
  if(three)return three;
  for(let depth=path.length-1;depth>=0;depth--){
   if(path[depth].curve)continue;
   const children=rows.filter(r=>r.order.length>depth&&path.slice(0,depth+1).every((step,i)=>
    sameCut(step,r.order[i])&&(i===depth||step.inside===r.order[i].inside)));
   if(children.length<2||!covered(children,depth))continue;
   const loose=children.filter(r=>r.order[depth].inside);
   const base=children.filter(r=>!r.order[depth].inside);
   const first=path[depth],axis=first.planes[first.planes.length-1].normal.clone().normalize();
   return {part,loose,base,axis,depth};
  }
 }
}
type Section="base"|"slice"|"lift";
type Leaf={surface:Surface;body:Fragment;section:Section};

// A tangential bisection can skim the bent distal end of the stalk.
// The small shaving does not touch the globe on its side of the plane.
// During paired inspection leave it supported by its matching cut face.
// Never reclassify a sample in the actual tray, change its cut or hide it.
function supportOffcut(parts:Leaf[]){
 const tips=parts.filter(p=>p.surface.id==="nerve");
 if(tips.length<2)return;
 let reach=0;
 const q=new V();
 for(const {surface} of parts){
  if(surface.id==="nerve")continue;
  const p=surface.geometry.attributes.position;
  for(let i=0;i<p.count;i++)reach=Math.max(reach,q.fromBufferAttribute(p,i).lengthSq());
 }
 if(!reach)return;
 for(const side of ["lift","base"] as const){
  const own=tips.filter(p=>p.section===side),opposite=tips.find(p=>p.section!==side);
  if(!opposite||!own.some(p=>p.surface.face)||!parts.some(p=>p.section===side&&p.surface.primary))continue;
  // The sphere enclosing every other tissue is a conservative test.
  // Use the closest point of each triangle, including its interior.
  const box=new T.Box3(),tri=new T.Triangle(),origin=new V();
  const isolated=own.every(({surface:{geometry:g}})=>{
   const p=g.attributes.position,index=g.index;
   const vertex=(i:number)=>index?index.getX(i):i;
   for(let j=0;j+2<(index?.count??p.count);j+=3){
    tri.a.fromBufferAttribute(p,vertex(j));
    tri.b.fromBufferAttribute(p,vertex(j+1));
    tri.c.fromBufferAttribute(p,vertex(j+2));
    if(!(tri.closestPointToPoint(origin,q).lengthSq()>reach+.0001))return false;
    box.expandByPoint(tri.a);box.expandByPoint(tri.b);box.expandByPoint(tri.c);
   }
   return true;
  });
  if(!isolated||box.isEmpty())continue;
  const section=opposite.section;
  for(const p of own)p.section=section;
  return {section,owner:own[0].body.uid,bed:opposite.body.uid,box:box.expandByScalar(.00001)};
 }
}

// One display group, with a lifting sub-group at the native centre of
// the extracted piece. No borrowing of the live mesh nodes. The preview
// shares immutable geometry and materials and never owns their disposal.
export class CutReview{
 private contact?:MovingContact;
 readonly row:Location;
 private lift=new T.Group();
 private pivot:T.Vector3;
 private pinch:T.Vector3;
 private offcut?:ReturnType<typeof supportOffcut>;
 get supportedTip(){return !!this.offcut}
 private wafer=new T.Group();
 private slip?:T.Vector3;
 private lookup=new Map<number,Section>();
 // The forceps and palm can be turned independently. Their attachments
 // stay in specimen coordinates as the same cut is opened or closed.
 readonly grip=new Q();
 private opening?:T.Quaternion;
 private initial:T.Quaternion;
 private exposed=false;
 private hidden=new Map<T.Object3D,boolean>();
 private size:number;
 private looseSize:number;
 private breadth:number;
 private fanned=false;
 private rollPlane?:T.Plane;
 private hinge?:RollingEdge;
 private neutral=new Q();
 private axis:T.Vector3;
 private shell?:{level:number;points:(T.BufferAttribute|T.InterleavedBufferAttribute)[]};
 private origin:T.Vector3;
 readonly part?:string;
 readonly count:number;
 constructor(match:Match,items:Location[],solo=false){
  this.axis=match.axis.clone();
  this.part=match.part;
  const parts:Leaf[]=[];
  for(const [rows,section] of [[match.base,"base"],[match.slice?[match.slice]:[],"slice"],[match.loose,"lift"]] as const)for(const {body} of rows){
   this.lookup.set(body.uid,section);
   for(const member of body.surfaces){
    const surface=body.mountedSurface(member);
    if(!surface)continue;
    if(match.part&&surface.id!==match.part&&(solo||section!=="base"))continue;
    parts.push({surface,body,section});
   }
  }
  this.count=this.lookup.size;
  const anchor=match.base[0].body,original=items.find(i=>i.body===anchor)!;
  if(anchor.deck.eye&&!match.slice&&!match.depth&&match.loose.length===1&&match.base.length===1&&
    match.loose[0].order[0].planes.length===1)this.offcut=supportOffcut(parts);
  const surfaces=parts.map(p=>p.surface);
  const all=bounds(surfaces),moving=bounds(parts.filter(p=>p.section==="lift").map(p=>p.surface));
  const union=new Fragment(anchor.deck,-1,surfaces,match.depth?[match.base[0].order[0].planes[0]]:[],anchor.scale);
  this.row={...original,body:union,attitude:original.attitude.clone()};
  this.pivot=moving.center;this.size=all.size;this.looseSize=moving.size;
  const box=new T.Box3();
  for(const part of parts)if(part.section==="lift")box.union(part.surface.geometry.boundingBox!);
  this.breadth=box.getSize(new V()).toArray().sort((a,b)=>b-a)[1];
  this.origin=all.center;
  this.initial=original.attitude.clone();
  const cut=match.loose[0].order[match.depth].planes;
  if(!match.slice&&cut.length===1&&this.axis.clone().applyQuaternion(this.initial).z>.72){
   this.rollPlane=cut[0].clone().normalize();
  }
  this.pinch=this.pivot.clone();
  if(anchor.deck.eye&&!match.slice){
   const plane=match.loose[0].order[match.depth].planes[0];
   const points=parts.filter(p=>p.section==="lift"&&p.surface.primary)
    .map(p=>p.surface.geometry.attributes.position);
   if(points.length)this.shell={level:plane.distanceToPoint(this.origin),points};
  }
  if(match.slice){
   // Let the middle section slide over its supporting face, rather
   // than suspending a third object in the air between the two hands.
   const span=bounds(parts.filter(p=>p.section==="slice").map(p=>p.surface)).size;
   const tangent=new V(-.885,-.31,-.086).applyQuaternion(this.initial.clone().invert()).projectOnPlane(this.axis);
   if(tangent.lengthSq()<.01)tangent.set(.1,.96,.2).projectOnPlane(this.axis);
   this.slip=tangent.normalize().multiplyScalar(.277*span).addScaledVector(this.axis,.009*span);
  }
  const nodes=[...union.group.children];
  for(const [i,item] of parts.entries()){
   const node=nodes[i] as T.Mesh;
   node.userData.fragment=this.offcut&&item.body.uid===this.offcut.owner&&item.surface.id==="nerve"?
    this.offcut.bed:item.body.uid;
   if(item.section==="slice")this.wafer.add(node);
   if(item.section!=="lift")continue;
   this.lift.add(node);node.position.copy(this.pivot).negate();
  }
  union.group.add(this.lift,this.wafer);
  this.lift.position.copy(this.pivot).sub(union.center);
  for(const {body} of [...match.base,...match.loose,...(match.slice?[match.slice]:[])]){
   const section=this.lookup.get(body.uid);
   const parent=section==="lift"?this.lift:section==="slice"?this.wafer:union.group;
   body.edgeNodes(parent,section==="lift"?this.pivot:this.origin,solo||section!=="base"?match.part:undefined);
   this.hidden.set(body.group,body.group.visible);body.group.visible=false;
  }
 }
 get group(){return this.row.body.group}
 get attitude(){return this.row.attitude}
 get width(){return this.size*this.group.scale.x}
 get relative(){return this.looseSize/this.size}
 get layout(){
  const s=this.group.scale.x;
  return holdPair(this.width,this.looseSize*s,this.breadth*s,this.fanned);
 }
 loadAt(percent:number,camera:T.Quaternion){
  if(!this.layout.paired)return;
  const load=this.contact?.payload(this.lift);
  if(!load)return;
  return {...load,camera,rolling:!!this.hinge,turn:this.grip.clone().multiply(this.neutral.clone().invert()),progress:clamp(percent/100,0,1)};
 }
 get sliced(){return !!this.slip}
 turnable(uid:number){return this.exposed&&this.lookup.get(uid)==="lift"}
 turnBase(heading:T.Quaternion){
  // While the two pieces still share a rim, rotate them together. Otherwise
  // a half-turn of the base could reverse the partially applied grip twist.
  if(!this.exposed){
   const delta=heading.clone().multiply(this.attitude.clone().invert());
   this.grip.premultiply(delta).normalize();
  }
  this.attitude.copy(heading);
 }
 contains(uid:number){return this.lookup.has(uid)}
 mark(m:Mark){
  if(!this.contains(m.body))return;
  if(m.part&&!this.row.body.parts.includes(m.part))return;
  const section=this.offcut&&m.body===this.offcut.owner&&this.offcut.box.containsPoint(m.local)?
   this.offcut.section:this.lookup.get(m.body);
  if(section==="slice")return this.wafer.localToWorld(m.local.clone().sub(this.origin));
  return section==="lift"?this.moved(m.local):this.row.body.point(m.local);
 }
 private moved(p:T.Vector3){return this.lift.localToWorld(p.clone().sub(this.pivot))}
 private align(camera:T.Quaternion){
  // Flip about the transverse axis. The free edge remains on the tool
  // side of the screen, including for a cut facing the camera exactly.
  const view=camera.clone().invert().multiply(this.initial);
  const a=this.axis.clone().applyQuaternion(view);
  const straight=new Q().setFromUnitVectors(a,new V(0,0,1)).multiply(view);
  if(this.rollPlane&&this.layout.paired){
   const side=new V(1,-.157,0).applyQuaternion(view.clone().invert());
   this.hinge=rollingEdge(this.rollPlane,this.lift,this.pivot,side,this.size);
  }
  // When opening side by side, keep corresponding upper edges together.
  const tilt=this.hinge?new Q().setFromEuler(new T.Euler(.205,Math.PI-.325,0,"YXZ")):
   new Q().setFromEuler(new T.Euler(Math.PI-.205,-.325,0,"YXZ"));
  this.grip.copy(camera).multiply(tilt).multiply(straight);
  this.neutral.copy(this.grip);
  this.opening=this.initial.clone().invert().multiply(this.grip);
  const toward=new V(1,-.19,.275).applyQuaternion(camera).applyQuaternion(this.grip.clone().invert());
  let longest=-Infinity;
  // Pinch the load-bearing shell rather than a nerve ending, vessel,
  // transparent medium or speck of tissue at the edge of the specimen.
  const shell=this.row.body.deck.eye?this.lift.children.filter(n=>n.userData.surface?.primary&&n.userData.surface.id==="sclera"):[];
  for(const child of shell.length?shell:this.lift.children){
   const pos=(child as T.Mesh).geometry.attributes.position;
   for(let j=0;j<pos.count;j++){
    const x=pos.getX(j),y=pos.getY(j),z=pos.getZ(j);
    const score=toward.x*x+toward.y*y+toward.z*z;
    if(score>longest){longest=score;this.pinch.set(x,y,z)}
   }
  }
 }
 // Separate first along the original cutting normal. Then lift toward
 // the observer and bring the cut face into view, keeping the grip fixed
 // to the original vertex even through free rotation.
 set(percent:number,camera:T.Quaternion){
  const t=clamp(percent/100,0,1),up=new V(0,1,0).applyQuaternion(camera);
  const toward=new V(0,0,1).applyQuaternion(camera);
  const right=new V(1,0,0).applyQuaternion(camera);
  const inverse=this.group.quaternion.clone().invert();
  if(!this.opening)this.align(camera);
  const layout=this.layout;
  const turn=layout.paired?smooth((t-.135)/.755):smooth((t-.21)/.74);
  this.exposed=t>=.66;
  this.lift.quaternion.identity().slerp(this.opening!,smooth((t-.24)/.65));
  // Keep the direction of the flip independent of the palm's current
  // heading, including close to a half-turn. A drag on an open cap only
  // affects the gripped piece. At zero the original surfaces coincide.
  const twist=inverse.clone().multiply(this.grip).multiply(this.opening!.clone().invert());
  if(this.slip)this.wafer.position.copy(this.slip).multiplyScalar(smooth((t-.36)/.56));
  const reach=layout.reach/this.group.scale.x;
  const delta=right.multiplyScalar(reach).addScaledVector(up,this.size*.026).addScaledVector(toward,this.size*.35);
  this.lift.position.copy(this.pivot).sub(this.origin).multiplyScalar(1-turn);
  this.lift.position.addScaledVector(this.axis,this.looseSize*.30*smooth(t/.39)*(1-turn));
  this.lift.position.addScaledVector(delta.applyQuaternion(inverse),turn);
  // Only the unturned pose participates in the rim roll. Apply the
  // independent drag around the fragment centre once the rim lets go.
  // Its weight is one before dragging becomes available at 66%.
  if(this.hinge)rollIntoHand(this.hinge,this.pivot.clone().sub(this.origin),this.lift,t);
  const turnWeight=this.hinge?smooth((t-.41)/.24):smooth((t-.18)/.47);
  // At exactly 180° both signs describe the same turn. Choose one
  // consistently even when a shared drag introduces roundoff in w.
  if(Math.abs(twist.w)<1e-10){
   const first=[twist.x,twist.y,twist.z].find(v=>Math.abs(v)>1e-8)??1;
   const sign=first<0?-1:1;
   twist.set(twist.x*sign,twist.y*sign,twist.z*sign,0).normalize();
  }
  this.lift.quaternion.premultiply(new Q().slerp(twist,turnWeight));
  // The curved shell otherwise sweeps through the bed while flipping.
  // Test its support along the cut normal in the original specimen frame.
  // Only lift during transit, leaving both the joined and displayed poses intact.
  const shell=this.shell;
  if(shell&&t>.23&&t<.89){
   const n=this.axis.clone().applyQuaternion(this.lift.quaternion.clone().invert());
   let low=Infinity;
   for(const p of shell.points)for(let i=0;i<p.count;i++){
    low=Math.min(low,n.x*p.getX(i)+n.y*p.getY(i)+n.z*p.getZ(i));
   }
   const gap=shell.level+this.axis.dot(this.lift.position)+low-n.dot(this.pivot);
   const ease=smooth((t-.23)/.09)*(1-smooth((t-.75)/.14));
   const extra=.5*(Math.hypot(gap,this.looseSize*.04)-gap);
   this.lift.position.addScaledVector(this.axis,ease*extra);
  }
  this.group.updateMatrixWorld(true);
  this.contact?.update(t>0);
  return this.moved(this.pinch);
 }
 place(held:HeldView){
  held.place(this.row,undefined,this.attitude,this.rollPlane?[this.size,this.looseSize,this.breadth]:undefined);
  this.fanned=held.fanned;
  held.receive(this.contact??=new MovingContact(this.group,this.lift,this.wafer));
 }
 close(){
  this.contact=undefined;
  this.group.removeFromParent();
  this.hidden.forEach((visible,obj)=>{obj.visible=visible});
  this.hidden.clear();
 }
}
