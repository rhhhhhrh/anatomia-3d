import * as THREE from "three";
import {TransformControls} from "three/examples/jsm/controls/TransformControls.js";
import type {OrbitControls} from "three/examples/jsm/controls/OrbitControls.js";

export type ToolTransformMode="translate"|"rotate";
/** Six-degree-of-freedom editor shared by mouse tools and future input adapters. */
export class ToolTransformController{
 private controls:TransformControls;private helper:THREE.Object3D;private enabled=false;private object:THREE.Object3D|null=null;private fine=false;
 constructor(scene:THREE.Scene,camera:THREE.Camera,private orbit:OrbitControls,private canvas:HTMLElement){this.controls=new TransformControls(camera,canvas);this.helper=this.controls.getHelper();this.helper.name="SURGICAL_TOOL_TRANSFORM";this.helper.visible=false;scene.add(this.helper);this.controls.setMode("translate");this.controls.setSize(.72);this.controls.addEventListener("dragging-changed",this.dragging);window.addEventListener("keydown",this.keydown);window.addEventListener("keyup",this.keyup);canvas.addEventListener("wheel",this.wheel,{passive:false});canvas.addEventListener("contextmenu",this.contextmenu);}
 attach(object:THREE.Object3D){this.object=object;this.controls.attach(object);this.sync();}
 setEnabled(enabled:boolean){this.enabled=enabled;this.sync();}
 setMode(mode:ToolTransformMode){this.controls.setMode(mode);this.applySnap();}
 getMode(){return this.controls.getMode() as ToolTransformMode;}
 translate(delta:THREE.Vector3){if(!this.object)return false;this.object.position.add(delta);return true;}
 rotate(euler:THREE.Euler){if(!this.object)return false;this.object.quaternion.multiply(new THREE.Quaternion().setFromEuler(euler)).normalize();return true;}
 private sync(){this.helper.visible=this.enabled&&Boolean(this.object);this.controls.enabled=this.enabled&&Boolean(this.object);}
 private applySnap(){this.controls.setTranslationSnap(this.fine?.001:.01);this.controls.setRotationSnap(THREE.MathUtils.degToRad(this.fine?1:5));}
 private dragging=(event:{value?:unknown})=>{this.orbit.enabled=!Boolean(event.value);};
 private keydown=(event:KeyboardEvent)=>{if(event.key==="Shift"){this.fine=true;this.applySnap();}if(!this.enabled)return;if(event.key.toLowerCase()==="g")this.setMode("translate");if(event.key.toLowerCase()==="r")this.setMode("rotate");if(event.key==="Escape")this.setEnabled(false);};
 private keyup=(event:KeyboardEvent)=>{if(event.key==="Shift"){this.fine=false;this.applySnap();}};
 private wheel=(event:WheelEvent)=>{if(!this.enabled||!this.object)return;event.preventDefault();const step=(this.fine?.001:.01)*Math.sign(event.deltaY);this.object.translateZ(step);};
 private contextmenu=(event:MouseEvent)=>{if(this.enabled)event.preventDefault();};
 dispose(){this.orbit.enabled=true;window.removeEventListener("keydown",this.keydown);window.removeEventListener("keyup",this.keyup);this.canvas.removeEventListener("wheel",this.wheel);this.canvas.removeEventListener("contextmenu",this.contextmenu);this.controls.removeEventListener("dragging-changed",this.dragging);this.controls.detach();this.controls.dispose();this.helper.removeFromParent();this.object=null;}
}
