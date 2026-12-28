export interface PreviewPresentationInput{phase:string;running:boolean;prepared:boolean;ready:boolean;fault:boolean;confirmed:boolean;eligible:boolean;hadManual:boolean;trackerReason:string;terminalReason?:string;eventNotice?:string}
/** All current labels and calibration gating derive from ONE captured tracker/session snapshot. */
export function presentCameraPreview(s:PreviewPresentationInput){
 const canConfirm=s.running&&s.ready&&!s.fault&&s.eligible;
 if(s.terminalReason)return{canConfirm:false,confirmed:false,currentStatus:s.terminalReason,confirmReason:'会话已终止，当前确认无效'};
 if(!s.running)return{canConfirm:false,confirmed:false,currentStatus:s.terminalReason|| (s.prepared?'入口已准备；请本人点击②':'未开启；请先准备并本人点击②'),confirmReason:'摄像头已停止，当前未确认'};
 if(s.fault)return{canConfirm:false,confirmed:false,currentStatus:'跟踪已暂停，刀具已禁用；被动视频不是有效跟踪',confirmReason:'③已禁用；需本人点击②重新识别，再稳定并人工确认'};
 if(!s.ready)return{canConfirm:false,confirmed:false,currentStatus:s.phase==='requesting'?'等待本人摄像头权限结果':'等待本地模型就绪',confirmReason:'模型未就绪，当前未确认'};
 if(s.confirmed)return{canConfirm,confirmed:true,currentStatus:'已人工确认；仅2D预览，不控制刀具',confirmReason:'当前确认有效；仅2D预览，不输出刀具控制'};
 const prefix=s.hadManual?'确认已失效，需重新人工确认':'当前未确认';
 return{canConfirm,confirmed:false,currentStatus:prefix+'；'+s.trackerReason,confirmReason:canConfirm?prefix+'；稳定条件已满足，请本人点击③':prefix+'；等待稳定单只张开手（5帧、年龄≤300ms）'};
}
