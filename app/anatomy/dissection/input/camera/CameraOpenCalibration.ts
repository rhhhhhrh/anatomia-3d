import type {HandPoint} from './CameraHandHoverMapper';

/** Candidate semantic policy, NOT measured anatomy or hidden-joint visibility.
 * Any three of four fingers must point away from the wrist
 * with nearly straight phalanges. Thumb separation alone cannot define open hand.
 * Fixed before the new real-image sweep; do not tune to a particular photograph.
 */
export const OPEN_CALIBRATION_POLICY=Object.freeze({minStraightness:.9,maxJointBendDeg:35,minExtendedFingers:3});
const fingers=[{id:'index',name:'食指',base:5},{id:'middle',name:'中指',base:9},{id:'ring',name:'无名指',base:13},{id:'little',name:'小指',base:17}] as const;
const length=(v:HandPoint)=>Math.hypot(v.x,v.y,v.z);
const minus=(a:HandPoint,b:HandPoint):HandPoint=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const dot=(a:HandPoint,b:HandPoint)=>a.x*b.x+a.y*b.y+a.z*b.z;
function bend(a:HandPoint,b:HandPoint){const denominator=length(a)*length(b);return denominator>1e-12?Math.acos(Math.max(-1,Math.min(1,dot(a,b)/denominator)))*180/Math.PI:Infinity;}

/** Rigid-pose/scale invariant model-geometry check; returns scalars only. */
export function inspectOpenFingerExtension(world:HandPoint[]){
 const metrics:Record<string,number|null>={openMinStraightness:OPEN_CALIBRATION_POLICY.minStraightness,openMaxJointBendDeg:OPEN_CALIBRATION_POLICY.maxJointBendDeg,openMinExtendedFingers:OPEN_CALIBRATION_POLICY.minExtendedFingers};
 if(world.length!==21||world.some(p=>![p.x,p.y,p.z].every(Number.isFinite)))return{eligible:false,reason:'张手校准的手指数据不完整或非有限；不推断遮挡关节',metrics};
 const extended=new Set<string>(),rejected:string[]=[];
 for(const finger of fingers){const [base,pip,dip,tip]=world.slice(finger.base,finger.base+4),a=minus(pip,base),b=minus(dip,pip),c=minus(tip,dip),ray=minus(tip,base),palm=minus(base,world[0]),total=length(a)+length(b)+length(c),straightness=total>1e-12?length(ray)/total:0,pipBend=bend(a,b),dipBend=bend(b,c),away=dot(ray,palm)>0&&length(minus(tip,world[0]))>length(palm);
  const qualifies=away&&straightness>=OPEN_CALIBRATION_POLICY.minStraightness&&pipBend<=OPEN_CALIBRATION_POLICY.maxJointBendDeg&&dipBend<=OPEN_CALIBRATION_POLICY.maxJointBendDeg;
  metrics[`${finger.id}Straightness`]=straightness;metrics[`${finger.id}PipBendDeg`]=Number.isFinite(pipBend)?pipBend:null;metrics[`${finger.id}DipBendDeg`]=Number.isFinite(dipBend)?dipBend:null;metrics[`${finger.id}AwayFromWrist`]=away?1:0;metrics[`${finger.id}Extended`]=qualifies?1:0;
  if(qualifies)extended.add(finger.id);else rejected.push(finger.name);
 }
 metrics.openExtendedCount=extended.size;
 const eligible=extended.size>=OPEN_CALIBRATION_POLICY.minExtendedFingers;
 return{eligible,reason:eligible?'候选展开手掌几何满足：至少3指展开；不要求全指笔直，不证明真实可见':`展开手掌校准需至少3指自然伸直并朝远离手腕方向，掌腕可见；当前${extended.size}/4指符合，未符合：${rejected.join('、')}。请先展开手掌再手动确认；这是模型几何检查，不是可见性认证`,metrics};
}
