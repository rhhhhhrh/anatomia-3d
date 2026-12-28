import * as THREE from "three";
import {SurgicalTool} from "./SurgicalTool";
/** Articulated candidate scissors with explicit blade, pivot and jaw semantics. */
export class Scissors extends SurgicalTool{
 private blades:THREE.Group[]=[];private openAngle=.36;
 constructor(id="scissors-1"){super(id,"scissors");this.root.userData.assetLevel="candidate";this.root.userData.reviewStatus="review-required";
 const steel=new THREE.MeshPhysicalMaterial({color:0xd9e2e3,metalness:1,roughness:.18,clearcoat:.8});
 for(const side of[-1,1]){const group=new THREE.Group(),blade=new THREE.Mesh(new THREE.BoxGeometry(.105,.008,.002),steel),shank=new THREE.Mesh(new THREE.BoxGeometry(.085,.006,.003),steel),ring=new THREE.Mesh(new THREE.TorusGeometry(.018,.0035,8,24),steel);blade.position.x=.052;shank.position.x=-.042;ring.position.x=-.097;group.add(blade,shank,ring);group.rotation.z=side*this.openAngle/2;this.root.add(group);this.blades.push(group)}
 this.tip.position.set(.105,0,0);this.edge.position.set(.055,0,0);this.jaw.position.set(.09,0,0);this.pivot.position.set(0,0,0);this.root.traverse(o=>{const m=o as THREE.Mesh;if(m.isMesh)m.castShadow=true});}
 setJawOpen(value:number){this.openAngle=THREE.MathUtils.clamp(value,0,.75);this.blades[0].rotation.z=-this.openAngle/2;this.blades[1].rotation.z=this.openAngle/2;const joints=this.root.userData.professionalJoints as Record<string,{node:THREE.Object3D;rotation:THREE.Euler}>|undefined;for(const [name,joint] of Object.entries(joints??{})){if(/SCISSORS_(BLADE|ARM)/i.test(name)){const side=name.endsWith("-1")?-1:1;joint.node.rotation.copy(joint.rotation);joint.node.rotation.z+=side*this.openAngle/2}}this.root.userData.jawOpen=this.openAngle;}
 getJawOpen(){return this.openAngle;}
}
