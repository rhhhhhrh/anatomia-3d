import * as T from "three";

const V=T.Vector3,Q=T.Quaternion,smooth=T.MathUtils.smoothstep;

// The moving fragment's local coordinates are centred on its own bounds.
// Keep one actual rim point stationary while the receiving wrist approaches.
// A tiny incised window and the middle slice of a stack use other grips.
export type RollingEdge={point:T.Vector3;axis:T.Vector3};

export function rollingEdge(plane:T.Plane,part:T.Group,centre:T.Vector3,toward:T.Vector3,span:number):RollingEdge|undefined{
 const n=plane.normal;
 const tangent=toward.clone().projectOnPlane(n);
 if(tangent.lengthSq()<.12)return;
 tangent.normalize();
 let most=-Infinity;
 const p=new V(),point=new V();
 const tolerance=span*.00036;
 for(const mesh of part.children){
  if(!(mesh instanceof T.Mesh)||!mesh.userData.surface)continue;
  const xyz=mesh.geometry.attributes.position;
  for(let i=0;i<xyz.count;i++){
   p.fromBufferAttribute(xyz,i);
   if(Math.abs(plane.distanceToPoint(p))>tolerance)continue;
   const d=p.dot(tangent);
   if(d>most){most=d;point.copy(p)}
  }
 }
 if(!Number.isFinite(most))return;
 plane.projectPoint(point,point);
 return {point:point.sub(centre),axis:n.clone().cross(tangent).normalize()};
}

// Work solely in the existing review transform. Never write to a saved
// fragment or accumulate an angle from the previous frame. This keeps
// reversal and arbitrary slider jumps identical to a continuous motion.
export function rollIntoHand(edge:RollingEdge,parentOffset:T.Vector3,part:T.Group,t:number){
 if(t<=0||t>=.664)return;
 // Fade the two rotations about their own axes. Blending between two
 // moving endpoints can change the shortest arc halfway through a drag.
 const release=smooth(t,.409,.664);
 const q=new Q().setFromAxisAngle(edge.axis,1.86*smooth(t,.015,.621)*(1-release));
 q.multiply(new Q().slerp(part.quaternion,release));
 part.quaternion.copy(q);
 const locked=parentOffset.clone().add(edge.point).sub(edge.point.clone().applyQuaternion(q));
 part.position.lerp(locked,1-smooth(t,.410,.609));
}
