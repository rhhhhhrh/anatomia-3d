import * as THREE from 'three';
import type {SurgicalTool} from '../tools/SurgicalTool';

export interface B0aToolSurfaceFrame {
 id:string;tip:THREE.Vector3;edge:THREE.Vector3;tangent:THREE.Vector3;inward:THREE.Vector3;faceNormal:THREE.Vector3;
}
/** Audits the actual visible project candidate blade, not an assumed common asset axis. */
export function inspectB0aToolSurfaceFrame(tool:SurgicalTool):B0aToolSurfaceFrame {
 tool.root.updateWorldMatrix(true,true);
 const professional=tool.root.children.find(child=>child.name==='PROFESSIONAL_ASSET_SCALPEL'&&child.visible);
 if(!professional&&tool.root.userData.scalpelConfiguration?.blade!=='10')throw new Error('b0a-blade-frame-not-reviewed-for-this-candidate');
 const blade=(professional?.getObjectByName('SCALPEL_BLADE_10')??(!professional?tool.root.getObjectByName('Scalpel_Blade'):undefined)) as THREE.Mesh|undefined;
 if(!blade?.isMesh)throw new Error('b0a-blade-frame-unavailable');
 const inverse=tool.root.matrixWorld.clone().invert(),geometry=blade.geometry.clone().applyMatrix4(inverse.multiply(blade.matrixWorld));geometry.computeBoundingBox();
 const material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide}),mesh=new THREE.Mesh(geometry,material),box=geometry.boundingBox!,size=box.getSize(new THREE.Vector3());
 try{
  const thin=professional?'y':'z';
  if(size.x<.025||size.x>.07||size[thin]>.003||size.x<=Math.max(size.y,size.z)*2)throw new Error('b0a-blade-geometry-frame-conflict');
  const tangent=new THREE.Vector3(1,0,0),faceNormal=professional?new THREE.Vector3(0,1,0):new THREE.Vector3(0,0,1),inward=professional?new THREE.Vector3(0,0,1):new THREE.Vector3(0,-1,0);
  if(professional){const axis=professional.getObjectByName('BLADE_AXIS_ANCHOR'),normal=professional.getObjectByName('BLADE_NORMAL_ANCHOR');if(!axis||!normal)throw new Error('b0a-required-blade-anchors-missing');const delta=normal.getWorldPosition(new THREE.Vector3()).sub(axis.getWorldPosition(new THREE.Vector3())).transformDirection(tool.root.matrixWorld.clone().invert());if(delta.dot(faceNormal)<.999)throw new Error('b0a-blade-anchor-conflict');}
  // The legacy fallback tip anchor is ~5mm behind its rendered apex. Locate the
  // real rendered cross-section tip and retain it as an explicit workspace proxy.
  const tipOrigin=tool.tip.position.clone();tipOrigin.x=box.max.x+.002;
  const tip=new THREE.Raycaster(tipOrigin,new THREE.Vector3(-1,0,0)).intersectObject(mesh)[0]?.point;
  const edgeOrigin=tool.edge.position.clone().addScaledVector(faceNormal,.01),edge=new THREE.Raycaster(edgeOrigin,faceNormal.clone().negate()).intersectObject(mesh)[0]?.point;
  if(!tip||!edge||tip.distanceTo(tool.tip.position)>.008||edge.distanceTo(tool.edge.position)>.003)throw new Error('b0a-tip-edge-surface-validation-failed');
  return{id:professional?.userData.assetRecordId??'procedural-blade10',tip:tip.clone(),edge:edge.clone(),tangent,inward,faceNormal};
 }finally{geometry.dispose();material.dispose();}
}

/** Rigid rest pose aligns measured cutting/tangent axes, never a fake incidence value. */
export function b0aRestQuaternion(frame:B0aToolSurfaceFrame,normal:THREE.Vector3,tangent:THREE.Vector3){
 const local=new THREE.Matrix4().makeBasis(frame.tangent,frame.inward,new THREE.Vector3().crossVectors(frame.tangent,frame.inward));
 const inward=normal.clone().negate(),world=new THREE.Matrix4().makeBasis(tangent,inward,new THREE.Vector3().crossVectors(tangent,inward));
 return new THREE.Quaternion().setFromRotationMatrix(world.multiply(local.transpose())).normalize();
}
