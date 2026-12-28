import type {CameraFrame,PhysicalHand} from './CameraHandHoverMapper';
import type {CameraPoseMode} from './CameraGripPose';import {inspectPrecisionGrip} from './CameraGripEligibility';
import {inspectHandData} from './CameraHandDiagnostics';
import {inspectPenGripPalm} from './CameraPenGrip';
import {inspectPartialHandEvidence} from './PartialHandEvidence';
/** Pure numeric 2D-preview eligibility. No Three runtime, pose output or instrument control. */
export class CameraPreviewTracker{
 stable=0;hands=0;label='未知';reason='等待稳定单只张开手';confirmed=false;lastInvalidationReason='';
 handDiagnostic:ReturnType<typeof inspectHandData>|ReturnType<typeof inspectPrecisionGrip>|null=null;
 partialEvidence:ReturnType<typeof inspectPartialHandEvidence>|null=null;
 private last=-Infinity;private center:[number,number]|null=null;private open=false;private confirmedLabel='';
 private openCalibrationReady=false;
 constructor(readonly generation:number,readonly selectedHand:PhysicalHand='Right',readonly poseMode:CameraPoseMode='open-hand'){}
 invalidate(reason:string){this.stable=0;this.open=false;this.openCalibrationReady=false;this.center=null;this.confirmed=false;this.confirmedLabel='';this.reason=reason;this.lastInvalidationReason=reason;}
 update(frame:CameraFrame,now:number){this.hands=frame.hands.length;this.handDiagnostic=null;this.partialEvidence=null;
  // A newly fresh packet cannot resurrect confirmation across a prior stale gap.
  if(Number.isFinite(this.last)&&(now-this.last>300||frame.timestamp-this.last>300))this.invalidate('有效帧间断超过300毫秒，需重新稳定并人工确认');
  if(frame.generation!==this.generation||!Number.isFinite(frame.timestamp)||frame.timestamp<=this.last||now-frame.timestamp>300||frame.timestamp>now+10){this.invalidate('旧帧或时间戳无效，需重新确认');return;}this.last=frame.timestamp;
  if(frame.hands.length!==1){this.label='未知';this.invalidate(frame.hands.length?'多手歧义，需仅展示所选实际手':'未识别到手');return;}
  const h=frame.hands[0],previousLabel=this.label;this.label=h.label;this.partialEvidence=inspectPartialHandEvidence(h);this.handDiagnostic=inspectHandData(h);if(!this.handDiagnostic.eligible){this.invalidate(this.handDiagnostic.reason);return;}if(this.stable>0&&previousLabel!==h.label){this.invalidate('模型标签变化，需重新确认');return;}
  if(this.poseMode==='open-to-grip'||this.poseMode==='pen-grip')this.openCalibrationReady=inspectPrecisionGrip(h,this.selectedHand,'open-calibration').eligible;
  const distance=(a:number,b:number)=>Math.hypot(h.world[a].x-h.world[b].x,h.world[a].y-h.world[b].y,h.world[a].z-h.world[b].z),scale=distance(5,17);if(scale<.015||scale>.16||distance(0,9)<.02){this.invalidate('掌尺度异常');return;}
  const ids=[0,5,9,13,17],center:[number,number]=[ids.reduce((n,i)=>n+h.landmarks[i].x,0)/5,ids.reduce((n,i)=>n+h.landmarks[i].y,0)/5];if(this.center&&Math.hypot(center[0]-this.center[0],center[1]-this.center[1])>.12){this.invalidate('位置突变，需重新确认');return;}if(this.confirmed&&this.confirmedLabel!==h.label){this.invalidate('模型标签变化，需重新确认');return;}this.center=center;this.stable++;this.open=distance(4,8)/scale>.45;if(this.poseMode!=='open-hand'){const grip=this.poseMode==='pen-grip'?(this.confirmed?inspectPenGripPalm(h,this.selectedHand):inspectPrecisionGrip(h,this.selectedHand,'open-calibration')):inspectPrecisionGrip(h,this.selectedHand,this.poseMode==='open-to-grip'?(this.confirmed?'observable-transition':'open-calibration'):'grip');this.handDiagnostic=grip;if(!grip.eligible){this.invalidate(grip.reason);return;}this.open=true;}this.reason=this.confirmed?'已人工确认；仅2D预览，不控制刀具':this.stable>=5&&this.open?'条件满足，请人工确认所选实际手':this.poseMode==='open-to-grip'?'先保持张手中立（5帧）':this.poseMode==='precision-grip'?'保持轻握刀中立姿态（5帧）':'等待稳定单只张开手（5帧）';
 }
 /** Pure observational read; reports stored authorization and effective expiry separately. */
 observe(now:number){const age=Number.isFinite(this.last)?Math.max(0,now-this.last):null;return{expired:age!==null&&age>300,hands:this.hands,label:this.label,stable:this.stable,selectedHand:this.selectedHand,ageMs:age,eligible:this.stable>=5&&this.open&&age!==null&&age<=300&&(this.poseMode!=='open-to-grip'&&this.poseMode!=='pen-grip'||this.openCalibrationReady),confirmed:this.confirmed,reason:this.reason,handDiagnostic:this.handDiagnostic?{...this.handDiagnostic,metrics:{...this.handDiagnostic.metrics}}:null};}
 /** Control-path polling still latches expiry; later packets need manual confirmation. */
 summary(now:number){const age=Number.isFinite(this.last)?Math.max(0,now-this.last):null;if(age!==null&&age>300&&(this.confirmed||this.stable>0))this.invalidate('有效帧已过期，需重新稳定并人工确认');return this.observe(now);}
 confirm(now:number){if(!this.summary(now).eligible){this.invalidate('尚未满足稳定单手、张开与新鲜度条件');return false;}this.confirmed=true;this.confirmedLabel=this.label;this.lastInvalidationReason='';this.reason='已人工确认；仅2D预览，不控制刀具';return true;}
}
