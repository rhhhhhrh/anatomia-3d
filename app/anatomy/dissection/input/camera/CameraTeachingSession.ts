import {CameraHandHoverMapper,type CameraFrame,type HoverSample,type HoverSettings} from './CameraHandHoverMapper';
import {CameraTeachingGesture,type TeachingGestureAction} from './CameraTeachingGesture';
interface TeachingBackend {
 beginCameraTeaching(session:string):boolean;armCameraHover(session:string):boolean;
 applyCameraTeaching(session:string,sample:HoverSample,action:TeachingGestureAction):boolean;
 cancelCameraTeaching(reason:string):void;endCameraHover():void;
 readonly cameraTeachingReason:string;
 reset():void;undo():void;
}
/** Preparation pipeline. Production gate is locked; tests inject explicit approval. */
export class CameraTeachingSession {
 readonly mapper:CameraHandHoverMapper;readonly gesture:CameraTeachingGesture;
 private started=false;private last=-Infinity;reason='not-started';
 constructor(readonly id:string,generation:number,private backend:TeachingBackend,approved:()=>boolean,depth01=.5){this.mapper=new CameraHandHoverMapper(generation);this.gesture=new CameraTeachingGesture(approved,depth01);}
 start(){if(this.started){this.reason='already-started';return false;}this.started=this.backend.beginCameraTeaching(this.id);this.reason=this.started?'await-explicit-hand-confirmation':'real-hand-hover-and-teaching-approval-locked';return this.started;}
 confirm(now:number){
  // Reconfirmation is a new attempt: cancel old backend/cache BEFORE recalibration.
  this.gesture.cancel('confirmation-cancels-old-attempt');
  this.backend.cancelCameraTeaching('confirmation-cancels-old-attempt');
  if(!this.started||!this.mapper.confirmActualHandAndCalibrate(now)||!this.gesture.confirm()||!this.backend.armCameraHover(this.id)){this.lost('confirmation-rejected');return false;}
  this.reason='confirmed-await-fresh-stable-open';return true;
 }
 configure(settings:HoverSettings,depth01:number){this.lost('settings-changed-reconfirm');this.mapper.configure(settings);this.gesture.setDepth(depth01);}
 update(frame:CameraFrame,now:number){
  if(!this.started)return false;const sample=this.mapper.update(frame,now);this.last=now;
  if(!sample){
   // Mapper owns invalidation. Preserve its valid pre-confirmation stable window.
   this.gesture.cancel(this.mapper.reason);this.backend.cancelCameraTeaching(this.mapper.reason);this.reason=this.mapper.reason;return false;
  }
  const hand=frame.hands[0],a=hand.world[4],b=hand.world[8],l=hand.world[5],r=hand.world[17];
  const ratio=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)/Math.hypot(l.x-r.x,l.y-r.y,l.z-r.z);
  const action=this.gesture.observe(ratio,frame.timestamp,now);this.reason=action.reason;
  if(action.kind==='cancel'){this.lost(action.reason);return false;}
  if(!this.backend.applyCameraTeaching(this.id,sample,action)){this.lost('controller-rejected: '+this.backend.cameraTeachingReason);return false;}
  if(action.kind==='release')this.reason=this.backend.cameraTeachingReason;
  return true;
 }
 watchdog(now:number){if(this.started&&now-this.last>300)this.lost('teaching-frame-timeout');}
 lost(reason:string){this.mapper.invalidate(reason);this.gesture.cancel(reason);this.backend.cancelCameraTeaching(reason);this.reason=reason;}
 stop(){this.lost('teaching-stop');this.backend.endCameraHover();this.started=false;}
 reset(){this.backend.reset();this.lost('teaching-reset');this.gesture.reset();}
 undo(){this.backend.undo();this.lost('teaching-undo');this.gesture.reset();}
 dispose(){this.stop();}
}
