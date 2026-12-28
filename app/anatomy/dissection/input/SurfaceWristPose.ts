import * as THREE from 'three';
import type {ToolPose} from './ToolInputAdapter';

/** Fusion returns baseline^-1 * orientation: a delta in the calibrated mounted
 * tool-local frame. Apply on the RIGHT of the captured world rest quaternion.
 * Mouse input owns reference TIP; IMU owns orientation, never XYZ integration. */
export function composeSurfaceWristPose(reference:ToolPose,relative:THREE.Quaternion,worldRest:THREE.Quaternion,tipOffset:THREE.Vector3):ToolPose {
 const values=[...reference.position.toArray(),...reference.quaternion.toArray(),...relative.toArray(),...worldRest.toArray(),...tipOffset.toArray(),reference.timestamp];
 if(!values.every(Number.isFinite)||Math.abs(relative.length()-1)>1e-5||Math.abs(worldRest.length()-1)>1e-5||Math.abs(reference.quaternion.length()-1)>1e-5)throw new Error('invalid-surface-wrist-pose');
 const tip=reference.position.clone().add(tipOffset.clone().applyQuaternion(reference.quaternion)),quaternion=worldRest.clone().multiply(relative).normalize();
 return{position:tip.sub(tipOffset.clone().applyQuaternion(quaternion)),quaternion,timestamp:reference.timestamp};
}
