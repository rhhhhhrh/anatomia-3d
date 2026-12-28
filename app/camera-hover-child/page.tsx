"use client";
import {useEffect,useRef,useState} from 'react';

function colorPenStatus(reason:string){
 switch(reason){
  case '候选刀具正在加载；只悬空，不切割':return '正在载入预览';
  case '刀具已就绪；等待本人重新校准，只悬空':
  case '等待本人校准授权':
  case '新会话待人工校准':return '预览就绪 · 等待校准';
  case '输入已撤销，需本人重新确认':return '跟随暂停';
  case '跟随已启用':return '正在跟随';
  default:return reason;
 }
}
const penBackdrop='radial-gradient(circle, #56708948 .6px, transparent .85px) 0 0 / 24px 24px, radial-gradient(ellipse at 55% 46%, #20364a, #132233 63%, #101b29)';

export default function HoverChild(){
 const [colorPen,setColorPen]=useState(false);
 const canvas=useRef<HTMLCanvasElement>(null),[reason,setReason]=useState('候选刀具正在加载；只悬空，不切割');
 useEffect(()=>{let disposed=false,cleanup=()=>{};const abort=new AbortController();void Promise.all([import('../anatomy/dissection/input/camera/CameraWorkspaceScene'),import('../anatomy/dissection/input/camera/HoverChildRuntime')]).then(async([{CameraWorkspaceScene},{HoverChildRuntime}])=>{if(disposed||!canvas.current)return;
 // Only the same-origin color pen embed opts in. Standalone and hand previews keep their existing view.
 const colorPenPreview=Boolean(window.frameElement?.closest('[data-color-pen]'));
 setColorPen(colorPenPreview);
 const scene=new CameraWorkspaceScene(canvas.current,colorPenPreview),receiverId=crypto.randomUUID(),requestId=crypto.randomUUID();let runtime:InstanceType<typeof HoverChildRuntime>|null=null;
 const ready=()=>window.parent.postMessage({v:1,kind:'hover-child-ready',receiverId},location.origin);const tell=(reason:string,fault:import('../anatomy/dissection/input/camera/HoverBridgeProtocol').HoverChildFault)=>{setReason(reason);window.parent.postMessage(fault,location.origin);};const prepared=(event:Event)=>{const d=(event as CustomEvent<{requestId:string;ready:boolean;reason:string}>).detail;if(d.requestId!==requestId||disposed||runtime)return;if(!d.ready){setReason(d.reason);return;}runtime=new HoverChildRuntime(scene,receiverId,location.origin,window.parent,tell);setReason('刀具已就绪；等待本人重新校准，只悬空');ready();};window.addEventListener('anatomia-camera-prepared',prepared,{signal:abort.signal});const receive=(e:MessageEvent)=>{if(e.origin===location.origin&&e.source===window.parent&&e.data?.v===1&&e.data?.kind==='hover-parent-ready'&&Object.keys(e.data).every(k=>['v','kind'].includes(k))){if(runtime)ready();return;}runtime?.receive(e);if(runtime)setReason(canvas.current?.dataset.cutInspection==='true'?'切口检查视角：已隐藏刀具，重置后恢复操作':runtime.receiver.snapshot.authorized?'跟随已启用':runtime.receiver.reason);};window.addEventListener('message',receive,{signal:abort.signal});cleanup=()=>{abort.abort();runtime?.dispose();scene.dispose();};
 const identity=await fetch('/api/build-identity',{cache:'no-store',signal:abort.signal}).then(r=>r.json()).catch(()=>null);if(disposed){cleanup();return;}if(identity)Object.assign(canvas.current.dataset,identity);window.dispatchEvent(new CustomEvent('anatomia-camera-prepare',{detail:{kind:'prepare',requestId}}));
 }).catch(error=>{if(!disposed)setReason('刀具视窗不可用：'+String(error));});return()=>{disposed=true;abort.abort();cleanup();};},[]);
 return <main style={{height:'100dvh',position:'relative',overflow:'hidden',background:colorPen?penBackdrop:'#e7efeb'}}>
  <canvas ref={canvas} data-anatomia-canvas style={{width:'100%',height:'100%',display:'block'}} aria-label="只读刀具悬空视窗"/>
  {colorPen?
   <p role="status" style={{position:'absolute',inset:'12px 14px auto',margin:0,display:'flex',alignItems:'center',justifyContent:'space-between',gap:6,flexWrap:'wrap',fontSize:12,lineHeight:1.5,pointerEvents:'none'}}>
    <span style={{color:'#c6d8e8',background:'#0f1c2bd9',border:'1px solid #30485b',borderRadius:7,padding:'4px 9px',overflowWrap:'anywhere'}}>{colorPenStatus(reason)}</span>
    <span style={{color:'#98afc4',fontSize:11}}>教学模型 · 未经医学审核</span>
   </p>:
   <p role="status" style={{position:'absolute',top:8,left:10,fontSize:12,color:'#315f50',background:'#ffffffdd',padding:6}}>{reason} · 候选资产未医学审核 · 平面跟随预览</p>
  }
 </main>
}
