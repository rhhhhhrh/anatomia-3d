import * as THREE from "three";
import type { FlowRangeValidation } from "./flowTypes";

export interface AnatomyCommonTransform {
  unitScale:number;
  translation:[number,number,number];
  rotationQuaternion:[number,number,number,number];
}
export const bodyParts3DCommonTransform:Readonly<AnatomyCommonTransform>={unitScale:0.001,translation:[0,0,0],rotationQuaternion:[0,0,0,1]};
export const bodyParts3DReferenceBounds={min:new THREE.Vector3(-0.333,-0.079,-0.247),max:new THREE.Vector3(0.334,1.642,0.046)};

export function transformFlowPointToAnatomySpace(point:readonly[number,number,number],transform:AnatomyCommonTransform=bodyParts3DCommonTransform):THREE.Vector3{
  const [sourceX,sourceY,sourceZ]=point;
  const result=new THREE.Vector3(sourceX,sourceZ,-sourceY).multiplyScalar(transform.unitScale);
  result.applyQuaternion(new THREE.Quaternion(...transform.rotationQuaternion));
  return result.add(new THREE.Vector3(...transform.translation));
}
export function expandedBodyPartsBounds(expansion=.15):THREE.Box3{
  const box=new THREE.Box3(bodyParts3DReferenceBounds.min.clone(),bodyParts3DReferenceBounds.max.clone());
  const size=box.getSize(new THREE.Vector3()).multiplyScalar(expansion);
  return box.expandByVector(size);
}
export function validateFlowCurveRange(points:THREE.Vector3[],curve:THREE.CatmullRomCurve3,length:number,bounds=expandedBodyPartsBounds()):FlowRangeValidation{
  const samples=curve.getPoints(64);
  const inside=points.filter(point=>bounds.containsPoint(point)).length;
  const outsideSamples=samples.filter(point=>!bounds.containsPoint(point)).length;
  const warnings:string[]=[];
  const ratio=outsideSamples/samples.length;
  if(inside!==points.length)warnings.push(`${points.length-inside} control point(s) outside expanded anatomy bounds`);
  if(ratio>.1)warnings.push(`${(ratio*100).toFixed(1)}% curve samples outside expanded anatomy bounds`);
  if(length>4)warnings.push(`abnormally large path length ${length.toFixed(3)}m`);
  return{insideControlPoints:inside,controlPointCount:points.length,outsideSampleRatio:ratio,lengthMeters:length,warnings};
}

