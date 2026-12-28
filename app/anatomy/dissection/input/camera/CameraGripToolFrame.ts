import * as THREE from 'three';import type {SurgicalTool} from '../../tools/SurgicalTool';import type {B0aToolSurfaceFrame} from '../B0aToolSurfaceFrame';import type {PhysicalHand} from './CameraHandHoverMapper';
/** Actual candidate grip/tip/edge axes; no virtual hand asset is needed. */
export function firstPersonGripQuaternion(tool:SurgicalTool,frame:B0aToolSurfaceFrame,hand:PhysicalHand){
 tool.root.updateWorldMatrix(true,true);const grip=tool.root.getObjectByName('GRIP_ANCHOR');
 const localGrip=grip?tool.root.worldToLocal(grip.getWorldPosition(new THREE.Vector3())):new THREE.Vector3(-.06,0,0);
 const forward=frame.tip.clone().sub(localGrip);if(forward.length()<.05)throw new Error('grip-tip-axis-invalid');forward.normalize();
 const down=frame.inward.clone().addScaledVector(forward,-frame.inward.dot(forward)).normalize();if(down.lengthSq()<.9)throw new Error('grip-edge-axis-invalid');
 const local=new THREE.Matrix4().makeBasis(forward,down,new THREE.Vector3().crossVectors(forward,down));
 const look=new THREE.Vector3(hand==='Right'?-.32:.32,-.2,-1).normalize(),edgeDown=new THREE.Vector3(0,-1,0).addScaledVector(look,look.y).normalize();
 const world=new THREE.Matrix4().makeBasis(look,edgeDown,new THREE.Vector3().crossVectors(look,edgeDown));
 return{quaternion:new THREE.Quaternion().setFromRotationMatrix(world.multiply(local.transpose())).normalize(),gripSource:grip?'candidate-GRIP_ANCHOR':'procedural-handle-reference',localGrip};
}
