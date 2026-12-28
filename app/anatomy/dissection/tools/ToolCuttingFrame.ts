import * as THREE from 'three';

/** Optional explicit candidate frame. Legacy assets retain their current frame. */
export function deriveToolCuttingFrame(root:THREE.Object3D,toolRoot:THREE.Object3D){
  const start=root.getObjectByName('EDGE_ANCHOR'),forward=root.getObjectByName('EDGE_TANGENT_ANCHOR');
  const axis=root.getObjectByName('BLADE_AXIS_ANCHOR'),normal=root.getObjectByName('BLADE_NORMAL_ANCHOR');
  if(!start||!forward||!axis||!normal)return null;
  toolRoot.updateWorldMatrix(true,true);
  const inverse=toolRoot.matrixWorld.clone().invert();
  const point=(node:THREE.Object3D)=>node.getWorldPosition(new THREE.Vector3()).applyMatrix4(inverse);
  const cutDirection=point(forward).sub(point(start)),faceNormal=point(normal).sub(point(axis));
  if(!cutDirection.toArray().every(Number.isFinite)||!faceNormal.toArray().every(Number.isFinite)||cutDirection.lengthSq()<1e-16||faceNormal.lengthSq()<1e-16)return null;
  cutDirection.normalize();faceNormal.normalize();
  if(Math.abs(cutDirection.dot(faceNormal))>1e-4)return null;
  return {cutDirection,faceNormal};
}
