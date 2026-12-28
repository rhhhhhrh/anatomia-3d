import type {CameraHand} from './CameraHandHoverMapper';
/** Feasibility diagnostics only. Does NOT provide a pose, control sample or automatic fallback. */
export function inspectPartialHandEvidence(hand:CameraHand|undefined){
 const ids=[0,5,9,17],points=hand?ids.map(i=>hand.landmarks[i]):[];
 const finiteCount=points.filter(p=>p&&[p.x,p.y,p.z].every(Number.isFinite)).length;
 const inBoundsCount=points.filter(p=>p&&[p.x,p.y].every(Number.isFinite)&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1).length;
 const span=points[1]&&points[3]?Math.hypot(points[1].x-points[3].x,points[1].y-points[3].y):NaN;
 return{modelReturnedHand:!!hand,anchorCount:finiteCount,inBoundsCount,imagePalmSpan:Number.isFinite(span)?span:null,
  planarNumericalCandidate:finiteCount===4&&inBoundsCount===4&&Number.isFinite(span)&&span>=.035,
  actualAnchorVisibility:'unverified' as const,possibleDegrees:'2D translation / image-plane angle only, subject to separate review' as const,
  full3RRecoverableFromImageAnchors:false,metricDepthAvailable:false,controlEnabled:false,
  limitation:hand?'模型坐标数值存在不代表指根可见；二维锚点不能唯一恢复遮挡3R，未接入控制':'模型未检出手时，本模型的手腕/指根备用也没有输入'};
}
