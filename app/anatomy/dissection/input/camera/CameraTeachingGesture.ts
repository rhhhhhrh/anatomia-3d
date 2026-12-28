export type TeachingGestureKind='wait'|'hover'|'press'|'drag'|'release'|'cancel';
export interface TeachingGestureAction{kind:TeachingGestureKind;timestamp:number;depth01:number;reason:string}
/** Normalized thumb/index pinch is a switch, NOT a force or medical depth sensor. */
export class CameraTeachingGesture {
 private confirmed=false;private openReady=false;private cutting=false;private completed=false;
 private last=-Infinity;private since=-Infinity;private candidate='';
 readonly limits=Object.freeze({close:.25,open:.48,stableMs:120,maxFrameGapMs:300});
 reason='locked-until-real-right-hand-hover-and-explicit-teaching-approval';
 constructor(private approved:()=>boolean,private depth01=.5){this.setDepth(depth01);}
 setDepth(value:number){if(!Number.isFinite(value)||value<=0||value>1)throw new Error('invalid-teaching-depth');this.depth01=value;this.cancel('teaching-depth-changed-reconfirm');}
 confirm(){if(!this.approved()){this.cancel('teaching-approval-locked');return false;}this.confirmed=true;this.openReady=false;this.cutting=false;this.last=-Infinity;this.candidate='';this.reason='await-stable-open-before-fresh-close';return true;}
 cancel(reason:string):TeachingGestureAction{this.confirmed=false;this.openReady=false;this.cutting=false;this.candidate='';this.last=-Infinity;this.reason=reason;return{kind:'cancel',timestamp:0,depth01:0,reason};}
 observe(ratio:number,timestamp:number,now:number):TeachingGestureAction{
  const out=(kind:TeachingGestureKind,reason:string,depth=0):TeachingGestureAction=>{this.reason=reason;return{kind,timestamp,depth01:depth,reason};};
  if(!this.approved())return this.cancel('teaching-approval-locked');
  if(!this.confirmed)return out('wait','explicit-hand-reconfirmation-required');
  if(![ratio,timestamp,now].every(Number.isFinite)||ratio<0||ratio>4||timestamp<=this.last||now-timestamp>300||timestamp>now+10||(this.last!==-Infinity&&timestamp-this.last>this.limits.maxFrameGapMs))return this.cancel('gesture-old-invalid-or-gap');
  this.last=timestamp;if(this.completed)return out('wait','single-straight-stroke-only-undo-reset-required');
  const signal=ratio<=this.limits.close?'closed':ratio>=this.limits.open?'open':'middle';
  if(signal!==this.candidate){this.candidate=signal;this.since=timestamp;}
  const stable=timestamp-this.since>=this.limits.stableMs;
  if(!this.openReady){if(signal==='open'&&stable){this.openReady=true;return out('hover','fresh-open-observed');}return out('wait','await-stable-open');}
  if(!this.cutting){if(signal==='closed'&&stable){this.cutting=true;return out('press','explicit-teaching-press',this.depth01);}return out('hover','hover-no-primary');}
  if(signal==='open'){if(!stable)return out('wait','opening-no-additional-sampling');this.cutting=false;this.completed=true;return out('release','submit-one-straight-stroke');}
  return out('drag','teaching-drag',this.depth01);
 }
 get active(){return this.confirmed;}
 reset(){this.completed=false;return this.cancel('teaching-reset-reconfirm-required');}
}
