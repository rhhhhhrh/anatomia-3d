import * as THREE from "three";
import type {AnatomyLayer,LayerMode,RegisteredStructure} from "../types";
import {isLayerVisible} from "../data/layerPolicy";
interface MaterialState{material:THREE.Material&{opacity:number;transparent:boolean};opacity:number;transparent:boolean;}
/** Short non-destructive fade used when moving between anatomical layers. */
export class LayerPeelingAnimator{
 private states:MaterialState[]=[];private elapsed=0;private duration=.28;private running=false;private fadeIn=false;private applyState:(()=>void)|null=null;
 transition(structures:readonly RegisteredStructure[],from:AnatomyLayer,to:AnatomyLayer,mode:LayerMode,applyState:()=>void,duration=.28){this.finish();const changed=structures.filter(item=>isLayerVisible(item.layer,from,mode)!==isLayerVisible(item.layer,to,mode));if(!changed.length){applyState();return false;}this.fadeIn=changed.some(item=>!isLayerVisible(item.layer,from,mode)&&isLayerVisible(item.layer,to,mode));this.states=[];const seen=new Set<THREE.Material>();for(const item of changed)for(const mesh of item.meshes){if(this.fadeIn)mesh.visible=true;const materials=Array.isArray(mesh.material)?mesh.material:[mesh.material];for(const raw of materials){const material=raw as MaterialState["material"];if(seen.has(material)||typeof material.opacity!=="number")continue;seen.add(material);this.states.push({material,opacity:material.opacity,transparent:material.transparent});material.transparent=true;if(this.fadeIn)material.opacity=0;}}this.applyState=applyState;this.duration=Math.max(.05,duration);this.elapsed=0;this.running=true;if(this.fadeIn)applyState();return true;}
 update(delta:number){if(!this.running)return false;this.elapsed+=Math.max(0,delta);const t=THREE.MathUtils.smoothstep(Math.min(1,this.elapsed/this.duration),0,1);for(const state of this.states){state.material.opacity=state.opacity*(this.fadeIn?t:1-t);state.material.needsUpdate=true;}if(t>=1)this.finish();return true;}
 finish(){if(!this.running)return;const apply=this.applyState;if(!this.fadeIn)apply?.();for(const state of this.states){state.material.opacity=state.opacity;state.material.transparent=state.transparent;state.material.needsUpdate=true;}this.states=[];this.applyState=null;this.running=false;}
 dispose(){this.finish();}
 get active(){return this.running;}
}
