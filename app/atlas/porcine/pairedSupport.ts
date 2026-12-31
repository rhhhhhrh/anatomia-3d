import * as T from "three";
import type {SupportMap} from "./palmSupport";

const V=T.Vector3,Q=T.Quaternion;
export const gloveUnit=.0335;
const smooth=T.MathUtils.smoothstep;

export type Payload={frame:T.Group;points:Float32Array};
export type RightLoad=Payload&{
 camera:T.Quaternion;
 turn:T.Quaternion;
 progress:number;
 rolling?:boolean;
};

// The deck is normalised. These dimensions describe a visible object
// against the modelled palm, not a measurement of an anatomical sample.
// Small samples, thin plugs and slender objects still use forceps.
export function holdPair(width:number,long:number,breadth:number,fanned=false){
 const paired=width>=gloveUnit*63&&long>=gloveUnit*51&&breadth>=gloveUnit*25;
 const reach=width*.453+long*.536;
 if(!paired)return {paired,reach,aim:width*.226,frame:width*1.37+long*.21};
 const across=Math.max(gloveUnit*(fanned?149:134),reach+gloveUnit*10);
 return {paired,reach:across,aim:across*.516,frame:across+width*1.27};
}

// Furthest point of the current glove in one direction, including
// articulation. The cloth cuff and tray are not contact surfaces.
export function edgeAlong(mesh:T.Mesh,axis:T.Vector3,origin:T.Vector3){
 const p=mesh.geometry.attributes.position;
 const e=mesh.matrixWorld.elements;
 const x=e[0]*axis.x+e[1]*axis.y+e[2]*axis.z;
 const y=e[4]*axis.x+e[5]*axis.y+e[6]*axis.z;
 const z=e[8]*axis.x+e[9]*axis.y+e[10]*axis.z;
 const d=(e[12]-origin.x)*axis.x+(e[13]-origin.y)*axis.y+(e[14]-origin.z)*axis.z;
 let tip=-Infinity;
 for(let i=0;i<p.count;i++)tip=Math.max(tip,p.getX(i)*x+p.getY(i)*y+p.getZ(i)*z);
 return (tip+d)/gloveUnit;
}
export function palmAcross(camera:T.Quaternion){
 const across=new V(1,0,0).applyQuaternion(camera);
 across.z=0;
 return across.lengthSq()>1.e-8?across.normalize():across.set(1,0,0);
}

// Present a second palm from the free side of the tray. The basis comes
// from the original opening, never the current viewing angle. A user
// leaning sideways can see behind the grip without steering either hand.
export function receiveHalf(hand:T.Group,map:SupportMap,load:RightLoad,centre:T.Vector3,clearance=0){
 const {frame,points,camera,turn,progress}=load;
 const across=palmAcross(camera);
 const yaw=Math.atan2(across.y,across.x);
 const rest=new Q().setFromEuler(new T.Euler(.265,.111,.081+yaw,"ZXY"));
 const impulse=new V(turn.x,turn.y,turn.z).multiplyScalar(2*turn.w);
 const angle=impulse.length()*.159*smooth(progress,.49,.93);
 if(angle>1.e-7)rest.premultiply(new Q().setFromAxisAngle(impulse.normalize(),angle));
 // Reach with the finger pads first, then turn the hand palm-up.
 const transfer=load.rolling?1-smooth(progress,.505,.74):0;
 if(transfer)rest.multiply(new Q().setFromEuler(new T.Euler(.078*transfer,-.19*transfer,0)));
 const up=new V(0,0,1).applyQuaternion(rest);
 const anchor=new V().setFromMatrixPosition(frame.matrixWorld);
 const x=across.dot(anchor.clone().sub(centre))/gloveUnit;
 // Approach under the outer edge as the section rolls open. Keep the
 // opposing inner digits apart. Ease into a fixed load-bearing distance.
 const gap=(load.rolling?93:128)-x;
 const reach=clearance+3+.5*(gap+Math.hypot(gap,8))+54*(1-smooth(progress,0,.34));
 const pivot=anchor.addScaledVector(across,gloveUnit*reach);
 if(transfer)pivot.addScaledVector(new V(0,1,0).applyQuaternion(rest),-26*transfer*gloveUnit);
 if(load.rolling&&progress<.32){
  const enter=1-smooth(progress,0,.32);
  pivot.addScaledVector(across,102*enter*gloveUnit)
   .addScaledVector(new V(0,1,0).applyQuaternion(camera),-118*enter*gloveUnit);
 }
 const under=load.rolling?0:1-smooth(progress,.19,.61);
 hand.quaternion.copy(rest);
 hand.scale.set(-gloveUnit,gloveUnit,gloveUnit);
 const e=new T.Matrix4().compose(pivot,rest,hand.scale).invert().multiply(frame.matrixWorld).elements;
 map.begin();
 let floor=Infinity,stand=-Infinity;
 // Use the same actual surface samples as the other hand. They remain
 // in the local space of the detached part, even after a full flip.
 for(let k=0;k<points.length;k+=3){
  const a=points[k],b=points[k+1],c=points[k+2];
  const u=e[0]*a+e[4]*b+e[8]*c+e[12],v=e[1]*a+e[5]*b+e[9]*c+e[13],h=e[2]*a+e[6]*b+e[10]*c+e[14];
  floor=Math.min(floor,h);
  stand=Math.max(stand,map.offer(u,v,h));
 }
 const seat=Math.max(-floor-8,Math.min(-floor+9,stand))-1;
 const height=map.seat(seat,"cup")+under*8.5;
 hand.position.copy(pivot).addScaledVector(up,-height*gloveUnit);
 hand.updateMatrixWorld(true);
 return height;
}
