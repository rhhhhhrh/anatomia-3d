import {diagnoseRecognition,type RecognitionSnapshot}from'./CameraRecognitionDiagnostic';
/** Explicit-click export. No arbitrary Worker/error text, even under known keys. */
export interface LocalDiagnosticInput{
 mode:string;selectedHand:string;backend:string;running:boolean;sourceHash:string;trackerAgeMs:number|null;
 recognition:RecognitionSnapshot;
 handFacts:{eligible:boolean;reason:string;metrics:Record<string,unknown>}|null;
 capture:{phase:string;workerAlive:boolean;trackingFault:boolean;droppedLateResults:number};
 bridge:{ready:boolean;authorized:boolean;reason:string;firstRevocation:Record<string,unknown>|null;neutralBaselinePresent?:boolean;controlAuthorized?:boolean};
}
const numericFields=['labelScore','labelThreshold','landmarkCount','worldCount','nonfiniteCount','outOfBoundsCount','cropBoundaryRejected','palmSpan','palmSpanMin','palmSpanMax','wristLength','wristLengthMin','palmFacing','palmFacingMin','normalArea','normalAreaMin','screenSpan','screenSpanMin','screenArea','screenAreaMin']as const;
const revocationNumbers=['epoch','generation','sequence','parentSentSequence','childFaultSequence','ageMs','gapMs','captureGapMs']as const;
const num=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:null;
const count=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=1e9?v:null;
const bool=(v:unknown)=>v===true;
const enumeration=(v:unknown,allowed:readonly string[])=>typeof v==='string'&&allowed.includes(v)?v:'unknown';
const reasons:Record<string,string>={
 '未识别到手':'no-detection','模型标签变化，需重新确认':'label-changed','位置突变，需重新确认':'position-jump',
 '有效帧已过期，需重新稳定并人工确认':'expired-result','有效帧间断超过300毫秒，需重新稳定并人工确认':'frame-gap',
 '握刀有效帧间断超过300毫秒，需重新中立校准':'frame-gap','样本过期，需本人重新确认':'expired-result',
 '手部位置突变或身份可能交换':'position-jump','握刀方向跳变或翻掌歧义；保持可见后重新校准':'orientation-jump',
 '超出候选握刀转角105度；放回中立位置后重新校准':'rotation-limit',
 '所选左右手与模型标签不一致；镜像不交换标签':'wrong-model-hand',
 '握笔姿掌基轴退化；无法提供相对3R，不降级为部分自由度':'palm-axis-degenerate',
 '握笔姿投影掌轴过窄或面积不足；不推断隐藏指根':'palm-projection-rejected',
 '已人工确认；仅2D预览，不控制刀具':'manual-confirmed','已授权刀具悬空；无切割':'manual-authorized'
};
for(const [text,code]of Object.entries({...reasons}))for(const prefix of ['预览撤权：','映射撤权：','刀具撤权：'])reasons[prefix+text]=code;
// Whole-string allowlist only, never substring-match or capture external errors.
const reason=(v:unknown)=>typeof v==='string'&&Object.hasOwn(reasons,v)?reasons[v]:'unknown-external-or-unmapped';
function metrics(value:unknown):Record<string,string|number|null>{const m=value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};return{
 ...Object.fromEntries(numericFields.filter(k=>Object.hasOwn(m,k)).map(k=>[k,num(m[k])])),
 label:enumeration(m.label,['Right','Left']),flow:enumeration(m.flow,['grip','open-calibration','observable-transition','pen-grip-palm']),
 actualAnchorVisibility:enumeration(m.actualAnchorVisibility,['unverified']),orientationSource:enumeration(m.orientationSource,['model-world-palm-estimate'])
};}
export function createLocalDiagnostic(s:LocalDiagnosticInput){
 const r=s.recognition,hand=s.handFacts?{eligible:bool(s.handFacts.eligible),reason:reason(s.handFacts.reason),metrics:metrics(s.handFacts.metrics)}:null;
 const safe:RecognitionSnapshot={running:bool(s.running),ready:bool(r.ready),fault:bool(r.fault),results:count(r.results)??0,rawHandCount:count(r.rawHandCount)??-1,rawAgeMs:num(r.rawAgeMs),trackerEligible:bool(r.trackerEligible),trackerConfirmed:bool(r.trackerConfirmed),trackerReason:reason(r.trackerReason),handFacts:hand?{eligible:hand.eligible,reason:hand.reason}:null,bridgeReady:bool(r.bridgeReady),bridgeAuthorized:bool(r.bridgeAuthorized),bridgeReason:reason(r.bridgeReason)};
 const h=s.bridge.firstRevocation;
 return{schema:'anatomia-local-diagnostic-v2',scope:'explicit-click finite scalars and fixed enums; not visibility or accuracy certification',current:{
 mode:enumeration(s.mode,['open-hand','precision-grip','open-to-grip','pen-grip']),selectedHand:enumeration(s.selectedHand,['Right','Left']),backend:enumeration(s.backend,['CPU','GPU']),
 sourceHash:typeof s.sourceHash==='string'&&/^[a-f0-9]{64}$/.test(s.sourceHash)?s.sourceHash:null,running:bool(s.running),
 interpretation:diagnoseRecognition(safe),raw:{handCount:count(r.rawHandCount),resultCount:count(r.results),ageMs:num(r.rawAgeMs),ready:bool(r.ready),fault:bool(r.fault)},
 tracker:{eligible:bool(r.trackerEligible),confirmed:bool(r.trackerConfirmed),ageMs:num(s.trackerAgeMs),reason:reason(r.trackerReason)},hand,
 capture:{phase:enumeration(s.capture.phase,['stopped','requesting','initializing','worker-start','inferencing','result','ready','tracking-fault-worker-pending','passive-video-worker-terminated']),workerAlive:bool(s.capture.workerAlive),trackingFault:bool(s.capture.trackingFault),droppedLateResults:count(s.capture.droppedLateResults)},
 bridge:{ready:bool(s.bridge.ready),authorized:bool(s.bridge.authorized),neutralBaselinePresent:bool(s.bridge.neutralBaselinePresent),controlAuthorized:bool(s.bridge.controlAuthorized??s.bridge.authorized),reason:reason(s.bridge.reason)}},
 history:{firstRevocation:(h?{...Object.fromEntries(revocationNumbers.filter(k=>Object.hasOwn(h,k)).map(k=>[k,num(h[k])])),source:enumeration(h.source,['preview','mapper','publisher-expiry','child','capture','lifecycle']),reason:reason(h.reason)}:null)as Record<string,string|number|null>|null,currentFailureNotReconstructedAfterStop:!bool(s.running)},
 safety:{cutAllowed:false,depthAvailable:false,actualVisibility:'unverified',clipboardOnlyAfterExplicitClick:true,autoUpload:false}};
}
