import * as THREE from "three";
import type { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

export interface CameraPose {position:[number,number,number];target:[number,number,number];}

/** Smooth, bounded camera motion for anatomical focus and saved views. */
export class CameraController{
 private startPosition=new THREE.Vector3();private startTarget=new THREE.Vector3();private endPosition=new THREE.Vector3();private endTarget=new THREE.Vector3();private elapsed=0;private duration=.35;private moving=false;private saved:CameraPose|null=null;
 constructor(private camera:THREE.PerspectiveCamera,private orbit:OrbitControls){}
 focus(box:THREE.Box3,duration=.35){if(box.isEmpty())return false;const center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3()),radius=Math.max(size.x,size.y,size.z,.03),direction=this.camera.position.clone().sub(this.orbit.target);if(!direction.lengthSq())direction.set(1,.25,1);direction.normalize();this.moveTo(center.clone().addScaledVector(direction,radius*3.2),center,duration);return true;}
 moveTo(position:THREE.Vector3,target:THREE.Vector3,duration=.35){this.startPosition.copy(this.camera.position);this.startTarget.copy(this.orbit.target);this.endPosition.copy(position);this.endTarget.copy(target);this.elapsed=0;this.duration=Math.max(.01,duration);this.moving=true;}
 update(delta:number){if(!this.moving)return false;this.elapsed+=Math.max(0,delta);const t=THREE.MathUtils.smoothstep(Math.min(1,this.elapsed/this.duration),0,1);this.camera.position.lerpVectors(this.startPosition,this.endPosition,t);this.orbit.target.lerpVectors(this.startTarget,this.endTarget,t);this.orbit.update();if(t>=1)this.moving=false;return true;}
 save(){this.saved={position:this.camera.position.toArray(),target:this.orbit.target.toArray()};return this.saved;}
 restore(duration=.35){if(!this.saved)return false;this.moveTo(new THREE.Vector3(...this.saved.position),new THREE.Vector3(...this.saved.target),duration);return true;}
 cancel(){this.moving=false;}
 get isMoving(){return this.moving;}
}
