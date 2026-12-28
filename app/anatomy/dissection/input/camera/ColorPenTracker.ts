import type {PenDetection,PenObservation} from './ColorPenDetector';
import type {HoverSample} from './CameraHandHoverMapper';
/** Manual arm latch. Never extrapolates across a loss or invents shaft roll/depth. */
export class ColorPenTracker {
 constructor(private readonly autoRecover=false){}
 private calibrated=false;
 forget(reason:string){this.calibrated=false;this.revoke(reason);}
 private last=-Infinity;private current:PenObservation|null=null;private baseline=0;private baselineArea=0;private angle=0;stable=0;active=false;reason='waiting';
 private preparingMiss=false;private lastValid=-Infinity;private preparationStart=-Infinity;
 revoke(reason:string){this.active=false;this.stable=0;this.current=null;this.preparingMiss=false;this.reason=reason;}
 update(result:PenDetection,timestamp:number,now:number):HoverSample|null {
  if(!Number.isFinite(timestamp)||!Number.isFinite(now)||timestamp<=this.last||now-timestamp>300||timestamp>now+10){this.revoke('stale-frame');return null;}
  if(timestamp-this.last>(this.active?300:500)||!this.active&&timestamp-this.preparationStart>2500)this.revoke('frame-gap');this.last=timestamp;
  if(!this.current)this.preparationStart=timestamp;
  const p=result.pen;
  if(!p&&result.reason==='missing-occluded-or-not-elongated'&&!this.active&&!this.calibrated&&this.current&&!this.preparingMiss&&timestamp-this.lastValid<=150){this.preparingMiss=true;this.reason='短暂未识别：保留准备进度，等待当前有效画面';return null;}
  if(!p||!p.center.every(v=>Number.isFinite(v)&&v>=0&&v<=1)||!Number.isFinite(p.axis)||!Number.isFinite(p.area)||p.area<=0){this.revoke(result.reason);return null;}
  if(!p.redRegion&&(this.active||this.calibrated)&&(p.area<this.baselineArea*.65||p.area>this.baselineArea*1.6)){this.revoke('target-area-changed-reconfirm');return null;}
  const previous=this.current;let delta=previous&&!p.redRegion?p.axis-previous.axis:0;delta=Math.atan2(Math.sin(2*delta),Math.cos(2*delta))/2;
  if(previous&&!p.redRegion&&(Math.hypot(p.center[0]-previous.center[0],p.center[1]-previous.center[1])>.12||Math.abs(delta)>.35)){this.revoke('ambiguous-axis-or-position-jump');return null;}
  this.preparingMiss=false;this.lastValid=timestamp;this.angle=p.redRegion?this.angle:previous?this.angle+delta:p.axis;this.current=p;this.stable++;if(this.autoRecover&&this.calibrated&&this.stable>=5)this.active=true;this.reason=this.active?'authorized-image-plane-only':'manual-confirm-required';
  const a=-Math.atan2(Math.sin(2*(this.angle-this.baseline)),Math.cos(2*(this.angle-this.baseline)))/2;return this.active?{pointer:[p.center[0]*2-1,1-p.center[1]*2],relativeQuaternion:[0,0,Math.sin(a/2),Math.cos(a/2)],timestamp}:null;
 }
 canConfirm(now:number){return !this.preparingMiss&&!!this.current&&this.stable>=5&&Number.isFinite(now)&&now-this.last<=300&&now>=this.last&&(this.active||now-this.preparationStart<=2500);}
 confirm(now:number){if(!this.canConfirm(now))return false;this.calibrated=this.autoRecover;this.baseline=this.angle;this.baselineArea=this.current!.area;this.active=true;return true;}
 expire(now:number){if(now-this.last>(this.active?300:500)||!this.active&&now-this.preparationStart>2500)this.revoke('stale-frame');}
}
