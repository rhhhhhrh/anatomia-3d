import * as T from "three";
import type {Fragment,Location} from "./Tray";

const V=T.Vector3,Q=T.Quaternion;
const ease=(x:number)=>x*x*(3-2*x);
const clamp=T.MathUtils.clamp;

/** Incremental screen-space trackball. The increments are in the
 * observer's frame, while the piece stays in the common desk frame. */
export class Trackball{
 private rotation:T.Quaternion;
 private prev:T.Vector2;
 constructor(private camera:T.Quaternion,private span:number,initial:T.Quaternion,p:T.Vector2){
  this.prev=p.clone();this.rotation=initial.clone();
 }
 turn(p:T.Vector2){
  const dx=p.x-this.prev.x,dy=p.y-this.prev.y;
  this.prev.copy(p);
  if(!(dx||dy))return this.rotation.clone();
  const axis=new V(dy,dx,0).normalize().applyQuaternion(this.camera);
  const angle=Math.hypot(dx,dy)*Math.PI/Math.max(65,this.span);
  return this.rotation.premultiply(new Q().setFromAxisAngle(axis,angle)).normalize().clone();
 }
}

type Transform={position:T.Vector3;quaternion:T.Quaternion;scale:number};
type Flight={body:Fragment;from:Transform;to:Transform;lift:number;escape:T.Vector3;stagger:number};
function pose(body:Fragment):Transform{
 const node=body.group;
 return {position:node.position.clone(),quaternion:node.quaternion.clone(),scale:node.scale.x};
}
function apply(body:Fragment,p:Transform){
 body.group.position.copy(p.position);body.group.quaternion.copy(p.quaternion);
 body.group.scale.setScalar(p.scale);body.group.updateMatrixWorld(true);
}
export type SourcePose=Map<Fragment,Transform>;
export function remember(items:Location[]):SourcePose{
 return new Map(items.map(i=>[i.body,pose(i.body)]));
}
export type Separation={parent:Fragment;normal:T.Vector3;window?:boolean;parts?:boolean};

/** Interpolate rigid bodies only. At time zero each new piece fits back
 * into the exact world space originally occupied by its parent. */
export class LayoutMotion{
 private parts:Flight[]=[];
 constructor(source:SourcePose,items:Location[],private start:number,split?:Separation,private duration=620){
  const parent=split&&source.get(split.parent);
  let ordinal=0;
  for(const {body} of items){
   const to=pose(body);
   let from=source.get(body),stagger=0;
   const escape=new V();
   if(!from&&parent&&split&&body.deck===split.parent.deck){
    const offset=body.center.clone().sub(split.parent.center).multiplyScalar(parent.scale).applyQuaternion(parent.quaternion);
    from={...parent,position:parent.position.clone().add(offset)};
    const dir=split.normal.clone().applyQuaternion(parent.quaternion);
    // A tissue plug first leaves the pocket along its own extraction
    // axis. Two halves initially move apart along the plane normal.
    const number=ordinal++;
    if(split.parts){
     if(number===1)escape.z+=.32;
    }else if(split.window){
     if(number===0)stagger=.18;
     else escape.copy(dir).multiplyScalar(.93);
    }else{
     const count=items.length-source.size+1;
     const sign=count===3?number-1:number===0?1:-1;
     escape.copy(dir).multiplyScalar(sign*.49);
     if(count===3&&number===1)escape.z+=.48;
    }
   }
   if(!from)continue;
   const angle=from.quaternion.angleTo(to.quaternion);
   const distance=from.position.distanceTo(to.position);
   if(distance<1e-6&&angle<1e-5&&Math.abs(from.scale-to.scale)<1e-6&&escape.lengthSq()<1e-6)continue;
   const lift=Math.min(.42,distance*.2)+Math.min(1.4,body.radius)*Math.min(1,angle*.49)*.98;
   this.parts.push({body,from,to,lift,escape,stagger});
  }
 }
 get active(){return this.parts.length!==0}
 advance(now:number){
  const t=clamp((now-this.start)/this.duration,0,1);
  if(t>=1){this.end();return false}
  for(const {body,from,to,lift,escape,stagger} of this.parts){
   const local=clamp((t-stagger)/(1-stagger),0,1);
   const u=ease(local),v=escape.lengthSq()?ease(clamp((local-.21)/.79,0,1)):u;
   const pose=body.group;
   pose.position.lerpVectors(from.position,to.position,v);
   pose.position.addScaledVector(escape,ease(clamp(local*3.2,0,1))*(1-v));
   pose.position.z+=Math.sin(Math.PI*local)*lift;
   pose.quaternion.slerpQuaternions(from.quaternion,to.quaternion,v);
   pose.scale.setScalar(T.MathUtils.lerp(from.scale,to.scale,u));
   // Never send the lower half under the tray when the new cut
   // normal points towards the table. The pose can be oblique.
   const d=new V(0,0,1).applyQuaternion(pose.quaternion.clone().invert());
   let bottom=Infinity;
   for(const surface of body.surfaces){
    const p=surface.geometry.attributes.position;
    for(let i=0;i<p.count;i++){
     const h=p.getX(i)*d.x+p.getY(i)*d.y+p.getZ(i)*d.z;
     if(h<bottom)bottom=h;
    }
   }
   pose.position.z=Math.max(pose.position.z,.004-(bottom-body.center.dot(d))*pose.scale.x);
   pose.updateMatrixWorld(true);
  }
  return this.active;
 }
 end(){
  for(const {body,to} of this.parts)apply(body,to);
  this.parts=[];
 }
}
