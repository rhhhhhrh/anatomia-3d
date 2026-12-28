import type {CameraHand,PhysicalHand} from './CameraHandHoverMapper';
import {inspectHandData} from './CameraHandDiagnostics';
/** Explicit palm-driven prop-grip contract, NOT pen detection or a grip classifier.
 * Numerical model anchors do not establish physical visibility or accurate 3R.
 * Distal finger shapes are intentionally not used after manual neutral capture.
 */
export function inspectPenGripPalm(hand:CameraHand,selected:PhysicalHand){
 const data=inspectHandData(hand,.8),metrics:Record<string,string|number|null>={...data.metrics,flow:'pen-grip-palm',actualAnchorVisibility:'unverified',orientationSource:'model-world-palm-estimate',penTracking:0,depthAvailable:0},fail=(reason:string)=>({eligible:false,reason,metrics});
 if(hand.label!==selected)return fail('所选左右手与模型标签不一致；镜像不交换标签');if(!data.eligible)return fail(data.reason);
 const p=(i:number)=>hand.world[i],d=(a:number,b:number)=>Math.hypot(p(a).x-p(b).x,p(a).y-p(b).y,p(a).z-p(b).z),span=d(5,17),length=d(9,0);
 Object.assign(metrics,{palmSpan:span,palmSpanMin:.015,palmSpanMax:.16,wristLength:length,wristLengthMin:.02});
 if(!(span>.015&&span<.16&&length>.02))return fail('握笔姿掌尺度异常；停止输出，不补猜遮挡掌轴');
 const x=[p(5).x-p(17).x,p(5).y-p(17).y,p(5).z-p(17).z],y=[p(9).x-p(0).x,p(9).y-p(0).y,p(9).z-p(0).z],n=[x[1]*y[2]-x[2]*y[1],x[2]*y[0]-x[0]*y[2],x[0]*y[1]-x[1]*y[0]],area3=Math.hypot(...n),facing=Math.abs(n[2]/area3),a=hand.landmarks[5],b=hand.landmarks[17],w=hand.landmarks[0],span2=Math.hypot(a.x-b.x,a.y-b.y),area2=Math.abs((a.x-w.x)*(b.y-w.y)-(a.y-w.y)*(b.x-w.x));
 Object.assign(metrics,{palmFacing:Number.isFinite(facing)?facing:null,palmFacingMin:.22,normalArea:area3,normalAreaMin:.0002,screenSpan:span2,screenSpanMin:.035,screenArea:area2,screenAreaMin:.0008});
 if(area3<.0002||!Number.isFinite(facing))return fail('握笔姿掌基轴退化；无法提供相对3R，不降级为部分自由度');
 if(facing<.22)return fail('握笔姿侧掌朝向不足；相对3R不可可靠使用，需重新人工校准');
 if(span2<.035||area2<.0008)return fail('握笔姿投影掌轴过窄或面积不足；不推断隐藏指根');
 return{eligible:true,reason:'握笔姿掌轴数值满足：手势带动XY及模型估计相对朝向；不跟踪笔，不认证真实可见性或3R精度',metrics};
}
