import * as THREE from 'three';

/** Explicit finite reference surface for the isolated B0a experiment, in metres. */
export interface SurfaceInputFrame {
 readonly id:string;
 readonly origin:THREE.Vector3;
 readonly normal:THREE.Vector3;
 readonly tangent:THREE.Vector3;
 readonly halfWidth:number;
 readonly halfHeight:number;
 readonly tipOffset:THREE.Vector3;
}

export function validateSurfaceInputFrame(frame:SurfaceInputFrame):boolean {
 return !!frame.id&&[...frame.origin.toArray(),...frame.normal.toArray(),...frame.tangent.toArray(),...frame.tipOffset.toArray(),frame.halfWidth,frame.halfHeight].every(Number.isFinite)
  &&Math.abs(frame.normal.length()-1)<1e-6&&Math.abs(frame.tangent.length()-1)<1e-6
  &&Math.abs(frame.normal.dot(frame.tangent))<1e-6&&frame.halfWidth>0&&frame.halfHeight>0;
}

/** Computes a real camera-ray/finite-plane intersection, never an unbounded snap. */
export function surfaceTipFromPointer(frame:SurfaceInputFrame,camera:THREE.Camera,pointer:THREE.Vector2):THREE.Vector3|null {
 if(!validateSurfaceInputFrame(frame))return null;
 const raycaster=new THREE.Raycaster();raycaster.setFromCamera(pointer,camera);
 const point=raycaster.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(frame.normal,frame.origin),new THREE.Vector3());
 if(!point)return null;
 const delta=point.clone().sub(frame.origin),bitangent=new THREE.Vector3().crossVectors(frame.normal,frame.tangent);
 return Math.abs(delta.dot(frame.tangent))<=frame.halfWidth&&Math.abs(delta.dot(bitangent))<=frame.halfHeight?point:null;
}

export function rootForSurfaceTip(tip:THREE.Vector3,quaternion:THREE.Quaternion,frame:SurfaceInputFrame):THREE.Vector3 {
 return tip.clone().sub(frame.tipOffset.clone().applyQuaternion(quaternion));
}

/** Camera mapper emits normalized WORKSPACE coordinates, not screen NDC.
 * Keep hover inside the same finite reference surface; never clamp invalid input. */
export function surfaceTipFromWorkspace(frame:SurfaceInputFrame,pointer:THREE.Vector2):THREE.Vector3|null{
 if(!validateSurfaceInputFrame(frame)||![pointer.x,pointer.y].every(n=>Number.isFinite(n)&&Math.abs(n)<=1))return null;
 const bitangent=new THREE.Vector3().crossVectors(frame.normal,frame.tangent);
 return frame.origin.clone().addScaledVector(frame.tangent,pointer.x*frame.halfWidth*.95).addScaledVector(bitangent,pointer.y*frame.halfHeight*.95);
}
