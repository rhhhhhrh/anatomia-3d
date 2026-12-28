import * as THREE from 'three';
export {inspectPrecisionGrip} from './CameraGripEligibility';
export type CameraPoseMode='open-hand'|'precision-grip'|'open-to-grip'|'pen-grip'|'color-pen';
/** World/camera-frame delta, not local-axis Euler guessing. Mirror is XY-only. */
export function gripRelativeRotation(current:THREE.Quaternion,neutral:THREE.Quaternion){return current.clone().multiply(neutral.clone().invert()).normalize();}
