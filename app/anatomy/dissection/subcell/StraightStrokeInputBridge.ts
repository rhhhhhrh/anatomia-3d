import * as THREE from "three";
import {SingleLayerBlindIncision} from "./SingleLayerBlindIncision";
interface PendingSample {point:THREE.Vector2;edge:THREE.Vector2;depth:number;timestamp:number;phase:string;s:number}
/** Pending amber line is diagnostic only; geometry changes once at a valid end. */
export class StraightStrokeInputBridge {
 readonly structure:ReturnType<SingleLayerBlindIncision["structure"]>;
 readonly preview:THREE.Line;readonly limits=Object.freeze({samples:400,straightDeviation:.00025,backtrack:.0001,depthDeviation:.0001,edgeChangeDegrees:10,edgePathDegrees:15,maxDepth:.005,width:.004});
 private samples:PendingSample[]=[];private rawHistory:PendingSample[]=[];private rejected="";private disposed=false;private reason="idle";
 constructor(readonly asset:SingleLayerBlindIncision,private readonly changed:(reason:string)=>void=()=>{}){
  this.structure=asset.structure();
  const geometry=new THREE.BufferGeometry();geometry.setAttribute("position",new THREE.BufferAttribute(new Float32Array(400*3),3));geometry.setDrawRange(0,0);
  this.preview=new THREE.Line(geometry,new THREE.LineBasicMaterial({color:0xe1ad32}));this.preview.name="PENDING_DIAGNOSTIC_NOT_A_WOUND";this.preview.visible=false;this.preview.frustumCulled=false;asset.group.add(this.preview);
 }
 record(worldPoint:THREE.Vector3,depth:number,worldEdge:THREE.Vector3,timestamp:number,phase="contact"){
  if(this.disposed)return;
  if(this.asset.snapshot().disposed){this.reject("asset-disposed");return;}
  if(this.asset.snapshot().committed){this.reject("second-segment-reset-or-undo-first");return;}
  if(this.rejected)return;
  if(![...worldPoint.toArray(),...worldEdge.toArray(),depth,timestamp].every(Number.isFinite)||depth<=0||depth>this.limits.maxDepth){this.reject("invalid-or-too-deep-sample");return;}
  this.asset.group.updateWorldMatrix(true,false);const m=this.asset.group.matrixWorld,e=m.elements,scale=this.asset.group.getWorldScale(new THREE.Vector3()),dot=(a:number,b:number)=>e[a]*e[b]+e[a+1]*e[b+1]+e[a+2]*e[b+2];
  if(!scale.toArray().every(v=>Math.abs(v-1)<1e-6)||[dot(0,4),dot(0,8),dot(4,8)].some(v=>Math.abs(v)>1e-6)){this.reject("non-rigid-metre-frame");return;}
  const point=this.asset.group.worldToLocal(worldPoint.clone()),direction=worldEdge.clone().transformDirection(m.clone().invert()),edge=new THREE.Vector2(direction.x,direction.y);
  if(!point.toArray().every(Number.isFinite)||Math.abs(point.z)>1e-5||Math.abs(point.x)>.060001||Math.abs(point.y)>.040001){this.reject("off-reference-plane-or-bounds");return;}
  if(edge.lengthSq()<1e-10){this.reject("undefined-edge-projection");return;}edge.normalize();
  const first=this.samples[0];if(first&&Math.abs(first.edge.dot(edge))<Math.cos(THREE.MathUtils.degToRad(this.limits.edgeChangeDegrees))){this.reject("unsupported-edge-change");return;}
  if(this.samples.length>=this.limits.samples){this.reject("pending-sample-capacity");return;}
  const previous=this.samples.at(-1),localPoint=new THREE.Vector2(point.x,point.y);
  if(previous&&timestamp<previous.timestamp){this.reject("non-monotonic-time");return;}
  this.samples.push({point:localPoint,edge,depth,timestamp,phase,s:(previous?.s??0)+(previous?previous.point.distanceTo(localPoint):0)});
  const positions=this.preview.geometry.getAttribute("position") as THREE.BufferAttribute;positions.setXYZ(this.samples.length-1,point.x,point.y,.00025);positions.clearUpdateRanges();positions.addUpdateRange(0,this.samples.length*3);positions.needsUpdate=true;this.preview.geometry.setDrawRange(0,this.samples.length);this.preview.visible=this.samples.length>1;this.reason="pending-preview-not-an-incision";this.changed(this.reason);
 }
 finish(){
  if(this.disposed)return false;
  if(!this.samples.length){if(this.rejected)this.reason=this.rejected;this.clearPending();return false;}
  const samples=this.samples,first=samples[0],last=samples.at(-1)!,axis=last.point.clone().sub(first.point),length=axis.length();let reason=this.rejected;
  if(!reason&&length<.005)reason="press-only-or-shorter-than-5mm";
  if(!reason){axis.multiplyScalar(1/length);let furthest=0;for(const sample of samples){const delta=sample.point.clone().sub(first.point),progress=delta.dot(axis),deviation=Math.abs(delta.x*axis.y-delta.y*axis.x);
   if(deviation>this.limits.straightDeviation){reason="unsupported-curved-path";break;}
   if(progress<furthest-this.limits.backtrack||progress>length+this.limits.backtrack){reason="unsupported-backtracking";break;}furthest=Math.max(furthest,progress);
   if(Math.abs(sample.edge.dot(axis))<Math.cos(THREE.MathUtils.degToRad(this.limits.edgePathDegrees))){reason="unsupported-edge-path-alignment";break;}
  }}
  // Preserve every bounded raw observation; geometry knots never replace the history.
  this.rawHistory=samples.map(sample=>({...sample,point:sample.point.clone(),edge:sample.edge.clone()}));
  const knots:{t:number;depth:number}[]=[];let groupInitialDepth=0;
  if(!reason)for(const sample of samples){
   const t=sample.point.clone().sub(first.point).dot(axis)/length,previous=knots.at(-1);
   if(previous&&t<previous.t-1e-8){reason="unsupported-profile-retraction";break;}
   if(previous&&Math.abs(t-previous.t)<=1e-8){
    if(t>1e-8&&Math.abs(groupInitialDepth-sample.depth)>this.limits.depthDeviation){reason="unsupported-stationary-depth-jump";break;}
    previous.depth=Math.max(previous.depth,sample.depth);continue;
   }
   if(previous&&Math.abs(previous.depth-sample.depth)>.002){reason="unsupported-depth-jump-over-2mm";break;}
   knots.push({t,depth:sample.depth});groupInitialDepth=sample.depth;
  }
  // Same-position groups must be final before simplification: a later maximum can
  // change the slope and invalidate an earlier apparently collinear observation.
  if(!reason){const finalized=knots.splice(0);for(const knot of finalized){knots.push(knot);while(knots.length>=3){const n=knots.length,a=knots[n-3],b=knots[n-2],c=knots[n-1];if(Math.abs(b.depth-THREE.MathUtils.lerp(a.depth,c.depth,(b.t-a.t)/(c.t-a.t)))>1e-10)break;knots.splice(n-2,1);}}}
  if(!reason&&knots.length>64)reason="depth-knot-capacity";
  if(knots.length){knots[0].t=0;knots.at(-1)!.t=1;}
  this.clearPending();
  if(reason){this.reason=reason;this.changed(reason);return false;}
  const result=this.asset.apply({points:[first.point,last.point],width:this.limits.width,depthStart:knots[0].depth,depthEnd:knots.at(-1)!.depth,depthProfile:knots});this.reason=result.ok?"committed-single-straight-incision":result.reason;this.changed(this.reason);return result.ok;
 }
 cancel(reason="cancelled"){if(this.disposed)return;this.clearPending();this.reason=this.asset.snapshot().committed?"committed-geometry-preserved; "+reason:reason;this.changed(this.reason);}
 rejectCurrent(reason:string){if(!this.disposed)this.reject(reason);}
 /** Immutable serializable observations from the last completed validation attempt. */
 history(){return this.rawHistory.map(sample=>({point:sample.point.toArray(),depth:sample.depth,timestamp:sample.timestamp,phase:sample.phase,s:sample.s}));}
 undo(){this.cancel("pending-cancelled-for-undo");const result=this.asset.undo();this.reason=result?"undo-restored-original":"nothing-to-undo";this.changed(this.reason);return result;}
 reset(){this.cancel("pending-cancelled-for-reset");this.asset.reset();this.reason="reset-original";this.changed(this.reason);}
 snapshot(){return{reason:this.reason,pendingPoints:this.samples.length,pendingLengthMetres:this.samples.length>1?this.samples[0].point.distanceTo(this.samples.at(-1)!.point):0,pendingDepthMaxMetres:this.samples.reduce((max,sample)=>Math.max(max,sample.depth),0),committed:this.asset.snapshot().committed,limits:this.limits,disposed:this.disposed};}
 dispose(){if(this.disposed)return;this.cancel("disposed");this.disposed=true;this.preview.removeFromParent();this.preview.geometry.dispose();(this.preview.material as THREE.Material).dispose();}
 private reject(reason:string){this.rejected=reason;this.reason=reason;this.preview.visible=false;this.changed(reason);}
 private clearPending(){if(this.samples.length)this.rawHistory=this.samples.map(sample=>({...sample,point:sample.point.clone(),edge:sample.edge.clone()}));this.samples.length=0;this.rejected="";this.preview.visible=false;this.preview.geometry.setDrawRange(0,0);}
}
