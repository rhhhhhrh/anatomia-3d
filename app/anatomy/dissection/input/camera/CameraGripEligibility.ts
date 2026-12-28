import type {CameraHand,PhysicalHand} from './CameraHandHoverMapper';import {inspectHandData} from './CameraHandDiagnostics';
import {inspectOpenFingerExtension} from './CameraOpenCalibration';
/** Geometry observability proxy, NOT a joint visibility/confidence estimate. */
export function inspectPrecisionGrip(hand:CameraHand,selected:PhysicalHand,flow:'grip'|'open-calibration'|'observable-transition'='grip'){
 const data=inspectHandData(hand,.8),metrics:Record<string,string|number|null>={...data.metrics,flow},fail=(reason:string)=>({eligible:false,reason,metrics});
 if(hand.label!==selected)return fail('所选左右手与模型标签不一致；镜像不交换标签');if(!data.eligible)return fail(data.reason);
 const p=(i:number)=>hand.world[i],distance=(a:number,b:number)=>Math.hypot(p(a).x-p(b).x,p(a).y-p(b).y,p(a).z-p(b).z),span=distance(5,17),length=distance(9,0);Object.assign(metrics,{palmSpan:span,palmSpanMin:.015,palmSpanMax:.16,wristLength:length,wristLengthMin:.02});
 if(!(span>.015&&span<.16&&length>.02))return fail(`掌尺度不满足：掌宽${span.toFixed(4)}需0.015–0.16，腕掌长${length.toFixed(4)}需>0.02；非实际手部测量`);
 const x=[p(5).x-p(17).x,p(5).y-p(17).y,p(5).z-p(17).z],y=[p(9).x-p(0).x,p(9).y-p(0).y,p(9).z-p(0).z],normal=[x[1]*y[2]-x[2]*y[1],x[2]*y[0]-x[0]*y[2],x[0]*y[1]-x[1]*y[0]],normalLength=Math.hypot(...normal),facing=Math.abs(normal[2]/normalLength);
 const a=hand.landmarks[5],b=hand.landmarks[17],w=hand.landmarks[0],screenSpan=Math.hypot(a.x-b.x,a.y-b.y),area=Math.abs((a.x-w.x)*(b.y-w.y)-(a.y-w.y)*(b.x-w.x));Object.assign(metrics,{palmFacing:Number.isFinite(facing)?facing:null,palmFacingMin:.22,normalArea:normalLength,normalAreaMin:.0002,screenSpan,screenSpanMin:.035,screenArea:area,screenAreaMin:.0008});
 if(normalLength<.0002)return fail(`掌基轴面积${normalLength.toFixed(5)}低于0.0002；展开掌面，不推断遮挡置信度`);if(facing<.22)return fail(`侧掌朝向系数${facing.toFixed(3)}低于0.22；不要侧掌，朝向摄像头`);if(screenSpan<.035)return fail(`画面掌宽${screenSpan.toFixed(3)}低于0.035；靠近一点并完整展示手`);if(area<.0008)return fail(`画面掌面积${area.toFixed(5)}低于0.0008；露出手腕和指根`);
 const pinch=distance(4,8)/span,indexReach=distance(8,5)/span;Object.assign(metrics,{thumbIndexRatio:pinch,indexReachRatio:indexReach,thumbIndexMin:.08,indexReachMin:.22,openCalibrationMin:.45});
 if(flow==='open-calibration'){if(pinch<=.45)return fail(`张手校准需拇食指间距比>0.45，当前${pinch.toFixed(3)}；先张手再点③`);const extension=inspectOpenFingerExtension(hand.world);Object.assign(metrics,extension.metrics);if(!extension.eligible)return fail(extension.reason);}else if(pinch<.08||indexReach<.22||flow==='grip'&&pinch>.95)return fail(`握姿间距不满足：拇食指比${pinch.toFixed(3)}、食指伸展比${indexReach.toFixed(3)}；不要握死拳，先恢复可观测掌面`);
 let curled=0;for(const [base,tip] of [[9,12],[13,16],[17,20]])if(distance(base,tip)/span<1.15)curled++;metrics.curledCount=curled;if(flow==='grip'&&curled<2)return fail('中指、无名指、小指自然弯曲；或选张手校准流程');
 let minJoint=Infinity,maxJoint=0;for(const [a,b] of [[5,6],[6,7],[7,8],[9,10],[10,11],[11,12]]){const ratio=distance(a,b)/span;minJoint=Math.min(minJoint,ratio);maxJoint=Math.max(maxJoint,ratio);}Object.assign(metrics,{jointRatioMin:minJoint,jointRatioMax:maxJoint,jointLower:.045,jointUpper:.95});if(minJoint<.045||maxJoint>.95)return fail(`关节长度比${minJoint.toFixed(3)}–${maxJoint.toFixed(3)}超出0.045–0.95；可能几何推断异常，保持张手`);
 return{eligible:true,reason:flow==='open-calibration'?'可张手中立校准；校准后只在掌基轴可观测时逐步轻握':'候选几何可观测；不是逐关节可见性置信度',metrics};
}
