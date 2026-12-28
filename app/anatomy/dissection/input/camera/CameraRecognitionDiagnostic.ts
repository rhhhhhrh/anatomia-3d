/** Read-only attribution of the current pipeline. Never grants input or mutates a gate. */
export interface RecognitionSnapshot{
 running:boolean;ready:boolean;fault:boolean;results:number;rawHandCount:number;rawAgeMs:number|null;
 trackerEligible:boolean;trackerConfirmed:boolean;trackerReason:string;
 handFacts:{eligible:boolean;reason:string}|null;
 bridgeReady:boolean;bridgeAuthorized:boolean;bridgeReason:string;
}
export type RecognitionStage='stopped'|'capture-fault'|'initializing'|'waiting-result'|'expired-result'|'no-detection'|'multiple-hands'|'data-or-rule-rejected'|'stabilizing'|'bridge-unready'|'manual-required'|'bridge-revoked'|'hover-authorized';
export function diagnoseRecognition(s:RecognitionSnapshot):{stage:RecognitionStage;message:string;inferredVisibility:false;controlGrant:false}{
 const result=(stage:RecognitionStage,message:string)=>({stage,message,inferredVisibility:false as const,controlGrant:false as const});
 if(!s.running)return result('stopped','当前已停止；停止画面的0结果不能还原此前握持识别原因，真实使用反馈仍有效');
 if(s.fault)return result('capture-fault','采集/推理安全暂停；不是凭握姿认定失败：'+s.trackerReason);
 if(!s.ready)return result('initializing','模型尚未就绪，不能评判握姿');
 if(s.results===0||s.rawAgeMs===null)return result('waiting-result','尚无本轮推理结果；不能认定已经检出或拒绝手');
 if(!Number.isFinite(s.rawAgeMs)||s.rawAgeMs>300||s.rawAgeMs<0)return result('expired-result','最近模型结果已过期或时间无效；不把旧结果当作当前识别');
 if(s.rawHandCount===0)return result('no-detection','模型本次返回0只手；尚未进入左右分类/握姿规则，放宽0.8门槛不能修复本次未检出');
 if(s.rawHandCount>1)return result('multiple-hands','模型返回多只手，单手身份歧义锁定');
 if(s.rawHandCount!==1)return result('data-or-rule-rejected','模型结果手数无效；没有可靠当前手数据');
 if(s.handFacts&&!s.handFacts.eligible)return result('data-or-rule-rejected','模型已返回手，但当前数据/分类/握姿规则拒绝：'+s.handFacts.reason);
 if(!s.trackerEligible&&!s.trackerConfirmed)return result('stabilizing','已有模型手结果，尚未满足人工校准条件：'+s.trackerReason);
 if(!s.bridgeReady)return result('bridge-unready','手部结果不等于已接线；刀具视窗尚未就绪');
 if(s.bridgeAuthorized&&s.trackerConfirmed)return result('hover-authorized','当前悬空授权；只说明规则通过，不证明遮挡关节真实可见或3R准确');
 if(s.trackerConfirmed)return result('bridge-revoked','当前确认与桥接授权不一致，保持禁用：'+s.bridgeReason);
 return result('manual-required','当前数值条件满足但未人工授权；历史过期/撤权不会由新鲜帧自动清除');
}
