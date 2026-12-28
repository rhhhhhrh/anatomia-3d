export interface HoverHeader{v:1;receiverId:string;sessionId:string;sessionGeneration:number;authorizationEpoch:number;sequence:number}
export type HoverBridgeMessage=(HoverHeader&{kind:'reset'})|(HoverHeader&{kind:'authorize';poseMode?:'open-hand'|'precision-grip'|'open-to-grip'|'pen-grip'|'color-pen';physicalHand?:'Right'|'Left'})|(HoverHeader&{kind:'clear'})|(HoverHeader&{kind:'sample';capturedAt:number;pointer:[number,number];relativeQuaternion:[number,number,number,number]});
const headerKeys=['v','receiverId','sessionId','sessionGeneration','authorizationEpoch','sequence','kind'];
/** Reject unknown actuator fields: this protocol cannot carry primary/depth/cut. */
export function parseHoverMessage(value:unknown):HoverBridgeMessage|null{
 if(!value||typeof value!=='object')return null;const m=value as Record<string,unknown>,sample=m.kind==='sample';
 if(typeof m.kind!=='string'||!['reset','authorize','clear','sample'].includes(m.kind)||m.v!==1||['receiverId','sessionId'].some(k=>typeof m[k]!=='string'||!(m[k] as string).length||(m[k] as string).length>100)||!Number.isSafeInteger(m.sessionGeneration)||Number(m.sessionGeneration)<1||!Number.isSafeInteger(m.authorizationEpoch)||Number(m.authorizationEpoch)<0||!Number.isSafeInteger(m.sequence)||Number(m.sequence)<0)return null;
 if(Object.keys(m).some(k=>![...headerKeys,...(sample?['capturedAt','pointer','relativeQuaternion']:m.kind==='authorize'?['poseMode','physicalHand']:[])].includes(k)))return null;
 if(m.kind==='authorize'&&(Object.hasOwn(m,'poseMode')&&m.poseMode!=='open-hand'&&m.poseMode!=='precision-grip'&&m.poseMode!=='open-to-grip'&&m.poseMode!=='pen-grip'&&m.poseMode!=='color-pen'||Object.hasOwn(m,'physicalHand')&&m.physicalHand!=='Right'&&m.physicalHand!=='Left'||(m.poseMode==='precision-grip'||m.poseMode==='open-to-grip'||m.poseMode==='pen-grip')&&m.physicalHand!=='Right'&&m.physicalHand!=='Left'))return null;
 if(m.kind==='reset'&&(m.authorizationEpoch!==0||m.sequence!==0)||m.kind==='authorize'&&(Number(m.authorizationEpoch)<1||m.sequence!==0)||sample&&(Number(m.authorizationEpoch)<1||Number(m.sequence)<1))return null;
 if(sample){if(!Number.isFinite(m.capturedAt)||!Array.isArray(m.pointer)||m.pointer.length!==2||!m.pointer.every(n=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=1)||!Array.isArray(m.relativeQuaternion)||m.relativeQuaternion.length!==4||!m.relativeQuaternion.every(n=>typeof n==='number'&&Number.isFinite(n))||Math.abs(Math.hypot(...m.relativeQuaternion)-1)>1e-5)return null;}
 return m as unknown as HoverBridgeMessage;
}
export type HoverChildFault=HoverHeader&{kind:'hover-child-fault';reason:string;ageMs:number|null;gapMs:number|null};
export function parseHoverChildSignal(value:unknown):{kind:'hover-child-ready';v:1;receiverId:string}|HoverChildFault|null{if(!value||typeof value!=='object'||Array.isArray(value))return null;const d=value as Record<string,unknown>;if(d.v!==1||typeof d.receiverId!=='string'||!d.receiverId.length||d.receiverId.length>100)return null;if(d.kind==='hover-child-ready')return Object.keys(d).every(k=>['v','kind','receiverId'].includes(k))?d as {kind:'hover-child-ready';v:1;receiverId:string}:null;if(d.kind!=='hover-child-fault'||typeof d.reason!=='string'||!d.reason.length||d.reason.length>240||Object.keys(d).some(k=>![...headerKeys,'reason','ageMs','gapMs'].includes(k))||[d.ageMs,d.gapMs].some(n=>n!==null&&(typeof n!=='number'||!Number.isFinite(n)||n< -10||n>1e9)))return null;const header={v:d.v,receiverId:d.receiverId,sessionId:d.sessionId,sessionGeneration:d.sessionGeneration,authorizationEpoch:d.authorizationEpoch,sequence:d.sequence,kind:'clear'};return parseHoverMessage(header)?d as unknown as HoverChildFault:null;}
/** One latest slot, latched revocation, lifecycle instance binding. No camera or controller dependency. */
export class HoverBridgeReceiver{
 private generation=0;private session='';private epoch=0;private floor=0;private sequence=0;private lastCaptured=-Infinity;private lastArrival=-Infinity;private latest:Extract<HoverBridgeMessage,{kind:'sample'}>|null=null;private enabled=false;
 reason='等待本人校准授权';
 constructor(readonly receiverId:string){}
 receive(value:unknown,boundary:{origin:string;expectedOrigin:string;sourceMatches:boolean},now:number){
  if(boundary.origin!==boundary.expectedOrigin||!boundary.sourceMatches)return'rejected-boundary';
  const m=parseHoverMessage(value);if(!m)return'rejected-schema';if(m.receiverId!==this.receiverId)return'rejected-receiver';
  if(m.kind==='reset'){if(m.sessionGeneration<=this.generation)return'rejected-generation';this.generation=m.sessionGeneration;this.session=m.sessionId;this.epoch=0;this.floor=0;this.sequence=0;this.lastCaptured=-Infinity;this.lastArrival=-Infinity;this.enabled=false;this.latest=null;this.reason='新会话待人工校准';return'reset';}
  if(m.sessionGeneration!==this.generation||m.sessionId!==this.session)return'rejected-session';
  // Check the OLD authorization before a message can replace its expired slot.
  // A genuinely new manual epoch may arm again; the old epoch cannot revive it.
  const expired=this.expire(now);
  if(m.kind==='authorize'){if(m.authorizationEpoch<=Math.max(this.epoch,this.floor))return expired?'expired':'rejected-authorization';this.epoch=m.authorizationEpoch;this.sequence=0;this.lastCaptured=-Infinity;this.lastArrival=-Infinity;this.enabled=true;this.latest=null;this.reason='已授权悬空，不切割';return'authorized';}
  if(expired)return'expired';
  if(m.kind==='clear'){if(m.authorizationEpoch<this.epoch)return'rejected-old-clear';this.revoke('输入已撤销，需本人重新确认');return'cleared';}
  if(!this.enabled||m.authorizationEpoch!==this.epoch||m.sequence<=this.sequence||m.capturedAt<=this.lastCaptured)return'rejected-sample';
  if(now-m.capturedAt>300||m.capturedAt>now+10){this.revoke('样本过期，需本人重新确认');return'expired';}
  this.sequence=m.sequence;this.lastCaptured=m.capturedAt;this.lastArrival=now;this.latest={...m,pointer:[...m.pointer],relativeQuaternion:[...m.relativeQuaternion]};return'sample';
 }
 private expire(now:number){const clock=this.latest?.capturedAt;if(this.enabled&&clock!==undefined&&(!Number.isFinite(now)||now-clock>300||clock>now+10)){this.revoke('样本过期，需本人重新确认');return true;}return false;}
 takeLatest(now:number){this.expire(now);return this.enabled?this.latest:null;}
 revoke(reason:string){this.floor=Math.max(this.floor,this.epoch);this.enabled=false;this.latest=null;this.reason=reason;}
 diagnostics(now:number){return{ageMs:Number.isFinite(this.lastCaptured)?now-this.lastCaptured:null,gapMs:Number.isFinite(this.lastArrival)?now-this.lastArrival:null};}
 get snapshot(){return{generation:this.generation,sessionId:this.session,authorizationEpoch:this.epoch,sequence:this.sequence,authorized:this.enabled,hasLatest:!!this.latest,reason:this.reason};}
}
