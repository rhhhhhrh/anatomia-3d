import type {CameraWorker} from './CameraCaptureSession';
export const COLOR_PROTOCOL='color-pen-v1';
export interface PenConfiguration{protocol:string;session:string;hue:number}
export function validPenConfiguration(c:unknown):c is PenConfiguration{if(!c||typeof c!=='object')return false;const p=c as PenConfiguration;return p.protocol===COLOR_PROTOCOL&&typeof p.session==='string'&&p.session.length>0&&p.session.length<=100&&[0,120,240,300].includes(p.hue);}
/** Color-only adapter: init and every ready/result are bound to an explicit session. */
export class ConfiguredPenWorker implements CameraWorker{
 onmessage:CameraWorker['onmessage']=null;onerror:CameraWorker['onerror']=null;private generation=0;private dead=false;private ready=false;
 constructor(private raw:CameraWorker,private configuration:PenConfiguration,private acknowledged:(hue:number|null)=>void){if(!validPenConfiguration(configuration))throw Error('颜色配置无效');raw.onerror=e=>this.onerror?.(e);raw.onmessage=e=>{if(this.dead)return;const m=e.data;if(m.kind==='ready'||m.kind==='result'){const c=m.colorConfiguration;if(m.generation!==this.generation||!validPenConfiguration(c)||c.session!==configuration.session||c.hue!==configuration.hue||m.kind==='result'&&!this.ready){this.acknowledged(null);this.onmessage?.({data:{kind:'error',generation:this.generation,reason:'实际识别颜色或会话不匹配，已停用；请停止后重新开启'}} as MessageEvent);this.terminate();return;}if(m.kind==='ready'){this.ready=true;this.acknowledged(c.hue);}}this.onmessage?.(e);};}
 postMessage(message:unknown,transfer?:Transferable[]){if(this.dead)return;const m=message as {kind:string;generation:number};if(m.kind==='init'){this.generation=m.generation;this.ready=false;this.raw.postMessage({...m,colorConfiguration:this.configuration},transfer);}else this.raw.postMessage(message,transfer);}
 terminate(){if(this.dead)return;this.dead=true;this.ready=false;this.acknowledged(null);this.raw.onmessage=null;this.raw.onerror=null;this.raw.terminate();}
}
export const penColorName=(hue:number)=>({0:'大红色',120:'鲜绿',240:'蓝色',300:'洋红'}[hue]??'未知');
export function penReasonZh(reason:string){return ({'missing-occluded-or-not-elongated':'未找到符合当前颜色及细长形状的笔','ambiguous-color-components':'找到多个同色区域，暂不跟随','manual-confirm-required':'已识别，等待稳定后人工确认','authorized-image-plane-only':'已授权，仅平面跟随','stale-frame':'画面过期，请重新确认','frame-gap':'采样间隔过长，重新准备','ambiguous-axis-or-position-jump':'位置或笔轴突跳，已停控','target-area-changed-reconfirm':'笔的可见面积变化过大，请重新确认'} as Record<string,string>)[reason]??reason;}
