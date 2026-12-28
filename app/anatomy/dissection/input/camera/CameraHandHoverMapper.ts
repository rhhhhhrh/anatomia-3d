import * as THREE from 'three';
import {inspectPrecisionGrip,gripRelativeRotation,type CameraPoseMode} from './CameraGripPose';
import {inspectHandData} from './CameraHandDiagnostics';
import {inspectPenGripPalm} from './CameraPenGrip';
export type PhysicalHand='Right'|'Left';
export interface HandPoint{x:number;y:number;z:number}
export interface CameraHand{label:string;labelScore:number;landmarks:HandPoint[];world:HandPoint[];cropBoundaryRejected?:boolean}
export interface CameraFrame{generation:number;timestamp:number;hands:CameraHand[];penDetection?:import('./ColorPenDetector').PenDetection}
export interface HoverSample{pointer:[number,number];relativeQuaternion:[number,number,number,number];timestamp:number}
export interface HoverSettings{selectedHand:PhysicalHand;mirror:boolean;poseMode?:CameraPoseMode;workspace:{left:number;right:number;top:number;bottom:number}}
const defaults:HoverSettings={selectedHand:'Right',mirror:true,workspace:{left:.15,right:.85,top:.15,bottom:.85}};
/** Handedness is classification, not identity/landmark confidence. Single-hand
 * confirmation and conservative continuity are required; this mapper never cuts. */
export class CameraHandHoverMapper{
 private settings:HoverSettings={...defaults,workspace:{...defaults.workspace}};private baseline:THREE.Quaternion|null=null;private label:string|null=null;private previous:THREE.Vector2|null=null;private stable=0;private last=-Infinity;private armed=false;
 private previousPalm:THREE.Quaternion|null=null;private filteredRelative=new THREE.Quaternion();
 private get gripMode(){return this.settings.poseMode==='precision-grip'||this.settings.poseMode==='open-to-grip'||this.settings.poseMode==='pen-grip';}
 reason='请只展示实际右手，稳定后确认并校准；当前不会切割';
 constructor(readonly generation:number){}
 configure(settings:HoverSettings){const w=settings.workspace;if(![w.left,w.right,w.top,w.bottom].every(Number.isFinite)||w.left<0||w.top<0||w.right>1||w.bottom>1||w.right-w.left<.2||w.bottom-w.top<.2||settings.poseMode!==undefined&&settings.poseMode!=='open-hand'&&settings.poseMode!=='precision-grip'&&settings.poseMode!=='open-to-grip'&&settings.poseMode!=='pen-grip')throw new Error('invalid-camera-workspace-or-pose-mode');this.settings={...settings,workspace:{...w}};this.label=null;this.baseline=null;this.invalidate('左右/镜像/工作区或握姿已改变，请重新确认');this.previous=null;this.stable=0;}
 get configuration(){return{...this.settings,workspace:{...this.settings.workspace}};}
 invalidate(reason:string){this.armed=false;this.stable=0;this.previous=null;this.previousPalm=null;this.candidate=null;this.reason=reason;}
 private inspect(frame:CameraFrame,now:number){
  if(frame.generation!==this.generation||!Number.isFinite(frame.timestamp)||frame.timestamp<=this.last||now-frame.timestamp>300||frame.timestamp>now+10){this.invalidate('旧帧、代次或时间戳无效');return null;}const dt=frame.timestamp-this.last;this.last=frame.timestamp;if(this.gripMode&&Number.isFinite(dt)&&dt>300){this.invalidate('握刀有效帧间断超过300毫秒，需重新中立校准');return null;}
  if(frame.hands.length!==1){this.stable=0;this.previous=null;this.invalidate(frame.hands.length?'双手/身份歧义，请只展示所选手':'未识别到手');return null;}
  const h=frame.hands[0],data=inspectHandData(h);if(!data.eligible){this.invalidate(data.reason);return null;}if(this.gripMode){const grip=this.settings.poseMode==='pen-grip'?(this.armed?inspectPenGripPalm(h,this.settings.selectedHand):inspectPrecisionGrip(h,this.settings.selectedHand,'open-calibration')):inspectPrecisionGrip(h,this.settings.selectedHand,this.settings.poseMode==='open-to-grip'?(this.armed?'observable-transition':'open-calibration'):'grip');if(!grip.eligible){this.invalidate(grip.reason);return null;}}
  if(this.label&&h.label!==this.label){this.stable=0;this.invalidate('模型左右标签改变；需重新确认实际手');return null;}
  const center=new THREE.Vector2();for(const i of [0,5,9,13,17])center.add(new THREE.Vector2(h.landmarks[i].x,h.landmarks[i].y));center.multiplyScalar(.2);
  const point=(i:number)=>new THREE.Vector3(h.world[i].x,-h.world[i].y,-h.world[i].z),y=point(9).sub(point(0)),x=point(5).sub(point(17)),scale=x.length(),z=new THREE.Vector3().crossVectors(x,y);
  if(scale<.015||scale>.16||y.length()<.02||z.length()<.0002){this.stable=0;this.invalidate('掌基底退化或尺度异常');return null;}x.normalize();z.normalize();y.crossVectors(z,x).normalize();
  if(this.previous&&center.distanceTo(this.previous)>.12){this.stable=0;this.previous=center;this.invalidate('手部位置突变或身份可能交换');return null;}this.previous=center;this.stable++;
  const q=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,y,z)),p4=point(4),p8=point(8);let open=p4.distanceTo(p8)/scale>.45;
  if(this.gripMode){open=true;if(this.previousPalm){const step=this.previousPalm.angleTo(q),limit=Math.min(.7,Math.max(.12,8*dt/1000));if(step>limit){this.invalidate('握刀方向跳变或翻掌歧义；保持可见后重新校准');return null;}if(!this.armed&&step>.08)this.stable=1;}this.previousPalm=q.clone();}
  return{h,center,q,open,dt};
 }
 private candidate:ReturnType<CameraHandHoverMapper['inspect']>=null;
 update(frame:CameraFrame,now:number):HoverSample|null{const item=this.inspect(frame,now);this.candidate=item;if(!item)return null;if(!this.armed||!this.baseline){this.reason=this.stable>=5?'手已稳定；请确认这是所选实际手并中立校准':'保持中立姿态，正在稳定识别（悬空，不切割）';return null;}const w=this.settings.workspace,c=item.center;if(c.x<w.left||c.x>w.right||c.y<w.top||c.y>w.bottom){this.invalidate('手超出校准工作区');return null;}let x=(c.x-w.left)/(w.right-w.left);if(this.settings.mirror)x=1-x;const y=1-(c.y-w.top)/(w.bottom-w.top);let q=this.baseline.clone().invert().multiply(item.q).normalize();if(this.gripMode){q=gripRelativeRotation(item.q,this.baseline);if(q.angleTo(new THREE.Quaternion())>Math.PI*105/180){this.invalidate('超出候选握刀转角105度；放回中立位置后重新校准');return null;}this.filteredRelative.slerp(q,1-Math.exp(-Math.max(1,item.dt)/60));q=this.filteredRelative.clone();}return{pointer:[x*2-1,y*2-1],relativeQuaternion:q.toArray(),timestamp:frame.timestamp};}
 confirmActualHandAndCalibrate(now:number){if(!this.candidate||this.stable<5||now-this.last>300||!this.candidate.open||(this.settings.poseMode==='open-to-grip'||this.settings.poseMode==='pen-grip')&&!inspectPrecisionGrip(this.candidate.h,this.settings.selectedHand,'open-calibration').eligible){this.invalidate(this.gripMode?'校准需稳定且可观测；张手流程必须先张手，再手动③':'需要稳定单手、张开拇指食指后再确认');return false;}this.label=this.candidate.h.label;this.baseline=this.candidate.q.clone();this.filteredRelative.identity();this.armed=true;this.reason=`已确认实际${this.settings.selectedHand==='Right'?'右':'左'}手 · hover-only；镜像不交换模型标签`;return true;}
 get active(){return this.armed;}
 /** Presence only; retained-but-revoked baseline never grants control or auto-rearms. */
 get neutralBaselinePresent(){return this.baseline!==null;}
 /** Anonymous UI summary only; never exposes landmark arrays or a motion history. */
 diagnostics(now:number){const age=Number.isFinite(this.last)?Math.max(0,now-this.last):null,openReady=(this.settings.poseMode!=='open-to-grip'&&this.settings.poseMode!=='pen-grip')||!!this.candidate&&inspectPrecisionGrip(this.candidate.h,this.settings.selectedHand,'open-calibration').eligible;return{neutralBaselinePresent:this.neutralBaselinePresent,controlAuthorized:this.armed,stableFrames:this.stable,modelLabel:this.candidate?.h.label??null,selectedHand:this.settings.selectedHand,poseMode:this.settings.poseMode??'open-hand',ageMs:age,calibrationEligible:!!this.candidate&&this.stable>=5&&age!==null&&age<=300&&this.candidate.open&&openReady,active:this.armed};}
}
