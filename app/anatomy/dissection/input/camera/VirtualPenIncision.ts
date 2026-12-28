import * as THREE from 'three';
import {StraightStrokeInputBridge} from '../../subcell/StraightStrokeInputBridge';
import {SingleLayerBlindIncision} from '../../subcell/SingleLayerBlindIncision';
/** Explicit virtual input only. Depth is a fixed teaching parameter, never camera measured. */
export class VirtualPenIncision {
 readonly bridge:StraightStrokeInputBridge;held=false;private disposed=false;
 private anchor:THREE.Vector3|null=null;private lastTime=0;private movedAt=0;
 /** Only fresh tracked samples may advance or settle a segment; no timer extrapolation. */
 autoSample(tip:THREE.Vector3,edge:THREE.Vector3,time:number){
  if(this.disposed||this.surface.snapshot().committed)return false;
  if(!Number.isFinite(time)||time<=this.lastTime||this.anchor&&(time-this.lastTime>300||tip.distanceTo(this.anchor)>.02)){this.cancel();return false;}
  if(!this.anchor){this.anchor=tip.clone();this.lastTime=time;this.movedAt=time;return false;}
  const moving=tip.distanceTo(this.anchor)>.0002;
  if(moving){if(!this.held){this.press();this.sample(this.anchor,edge,this.lastTime);}this.sample(tip,edge,time);this.anchor=tip.clone();this.movedAt=time;}
  this.lastTime=time;
  if(this.held&&!moving&&time-this.movedAt>=350){const result=this.release();this.anchor=null;return result;}
  return false;
 }
 constructor(readonly surface:SingleLayerBlindIncision){this.bridge=new StraightStrokeInputBridge(surface);}
 press(){if(this.disposed||this.surface.snapshot().committed)return false;this.bridge.cancel();this.held=true;return true;}
 sample(tip:THREE.Vector3,edge:THREE.Vector3,time:number){if(!this.held||this.disposed)return;this.surface.group.updateWorldMatrix(true,false);const local=this.surface.group.worldToLocal(tip.clone());if(Math.abs(local.z)>.002||Math.abs(local.x)>.058||Math.abs(local.y)>.038){this.cancel();return;}local.z=0;this.bridge.record(this.surface.group.localToWorld(local),.002,edge,time,'explicit-virtual-hold');}
 release(){if(!this.held)return false;this.held=false;return this.bridge.finish();}
 cancel(){this.held=false;this.anchor=null;this.lastTime=0;this.bridge.cancel('tracking-loss-or-cancel');}
 reset(){this.cancel();this.bridge.reset();}
 dispose(){if(this.disposed)return;this.cancel();this.bridge.dispose();this.disposed=true;}
}
