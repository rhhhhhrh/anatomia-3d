import {lineFor} from "./bilateralCatalog";
import * as T from "three";
import {curvedFrame,incisionFrame} from "./cutEdge";
import {locateCurve} from "./curvedPath";
import {SlitField} from "./slitField";
import {stretchPatch,flankPatches} from "./slitPatch";
import {softSurface} from "./TissueFlex";
import type {Fragment,Partition} from "./Tray";

function lastSlit(record?:Pick<Partition,"route">){
 const last=record?.route.at(-1);
 if(last?.curve&&!last.inside)return curvedFrame(last.curve);
 return last&&!last.inside&&last.planes.length===9?incisionFrame(last.planes):undefined;
}

/** Read the original finite incision, including after undo and reload.
 * A planar split or sampling window on this member ends this affordance. */
export function latestIncision(body?:Fragment,part?:string,isolated=false){
 if(!body?.edited)return;
 if(body.parts.length<=1){
  const key=body.parts[0],frame=lastSlit(body);
  return frame&&softSurface(key??body.deck.id)?{frame,key}:undefined;
 }
 if(part){
  const frame=lastSlit(body.records.get(part));
  if(frame&&softSurface(part))return {frame,key:part};
 }
 // The selection can be an underlying organ seen through the opening.
 // Only fall back when the mounted specimen has one unambiguous slit.
 if(isolated)return;
 let target;
 for(const [key,record] of body.records){
  const frame=lastSlit(record);
  if(!frame||!softSurface(key))continue;
  if(target)return;
  target={frame,key};
 }
 return target;
}

type Patch=NonNullable<ReturnType<typeof stretchPatch>>;
type Target=NonNullable<ReturnType<typeof latestIncision>>;
const onMember=(key:string|undefined,id?:string)=>!key||key===id||!!id&&lineFor(key)===id;

export class SlitStretch{
 private session?:{body:Fragment;key?:string;field:SlitField;patches:Patch[];amount:number};
 get active(){return !!this.session}
 get amount(){return this.session?.amount??0}
 matches(body:Fragment|undefined,slit?:Target){
  return !!slit&&this.session?.body===body&&this.session?.key===slit.key;
 }
 begin(body:Fragment,slit:Target,compact:boolean,field=new SlitField(slit.frame,undefined,!!lineFor(slit.key))){
  this.clear();
  const patches:Patch[]=[],{key}=slit;
  let budget=compact?28000:72000;
  // The skin, its floor, cut walls and rolled rims must all open in
  // register. Adjacent mounted organs and tray pieces are independent.
  const meshes=body.group.children.filter((n):n is T.Mesh=>
   n.visible&&n instanceof T.Mesh&&onMember(key,n.userData.surface?.id));
  if(lineFor(key)&&(body.deck?.carpRevision===3||body.deck?.carpRevision===4)){
   patches.push(...flankPatches(meshes,field,budget,compact));
  }else for(const node of meshes){
   const patch=stretchPatch(node,field,budget,compact);
   if(patch){budget-=patch.added;patches.push(patch)}
  }
  if(!patches.length)return false;
  this.session={body,key,field,patches,amount:0};
  return true;
 }
 move(value:number){
  const s=this.session;
  if(!s||!Number.isFinite(value))return;
  s.amount=T.MathUtils.clamp(value,0,1);
  for(const patch of s.patches)patch.move(s.amount);
 }
 adjust(body:Fragment,part:string|undefined,point:T.Vector3){
  const s=this.session;
  return s&&body===s.body&&onMember(s.key,part)?s.field.point(point,s.amount):point;
 }
 clear(){
  for(const patch of this.session?.patches??[])patch.free();
  this.session=undefined;
 }
}

// A held lip has a direction, not an arbitrary 3D translation. Drag
// perpendicular to the stroke, in the grabbed lip's outward direction.
// A tangential or inward gesture never drags the opposite side through it.
export class MarginGrip extends SlitStretch{
 private contact?:{across:T.Vector3;amount:number};
 private spring?:{start:number;level:number};
 get easing(){return !!this.spring}
 engage(body:Fragment,part:string|undefined,at:T.Vector3,compact:boolean,isolated:boolean){
  this.clear();
  const target=latestIncision(body,part,isolated);
  if(!target||!onMember(target.key,part))return false;
  const {frame}=target;
  const d=at.clone().sub(frame.center);
  if(frame.curve)locateCurve(frame.curve,at,d);
  const t=frame.curve?2*d.x-1:d.dot(frame.along)/frame.reach;
  const x=frame.curve?d.y:d.dot(frame.across),z=frame.curve?1+d.z/frame.depth:d.dot(frame.up)/frame.depth;
  if(Math.abs(t)>.8||z<.23||z>1.45||
     Math.abs(x)<frame.half*.16||Math.abs(x)>Math.min(frame.half*2.86,frame.reach*.29))return false;
  const side=x>0?1:-1;
  const field=new SlitField(frame,{side,t},!!lineFor(target.key));
  const across=(field.bend?.across(t)??frame.across.clone()).multiplyScalar(side);
  const amount=field.point(at,1).clone().sub(at).dot(across);
  const travel=field.bend?.travel(side)??field.lift;
  if(!(amount>0)||amount<travel*.104||!this.begin(body,target,compact,field))return false;
  this.contact={across,amount};
  return true;
 }
 pull(delta:T.Vector3){
  if(this.contact)this.move(delta.dot(this.contact.across)/this.contact.amount);
 }
 release(now:number){
  if(this.amount>0)this.spring={start:now,level:this.amount};
  else this.clear();
 }
 relax(now:number){
  if(!this.spring)return;
  const t=T.MathUtils.clamp((now-this.spring.start)/320,0,1);
  if(t===1)this.clear();
  else this.move(this.spring.level*(1-t)**3*(1+2*t));
 }
 override clear(){
  this.spring=this.contact=undefined;
  super.clear();
 }
}
