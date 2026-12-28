"use client";
import {useEffect,useEffectEvent,useRef,useState} from "react";
import {WristSerialSession,type WristSerialStatus} from "../anatomy/dissection/input/WristSerialSession";
import {selectWristPort,explainWristConnection,type WebSerial} from "./wristPort";
import type {AtlasScene} from "./Scene";
import {Icon} from "./Icon";

const api=()=>typeof navigator!=="undefined"?(navigator as Navigator&{serial?:WebSerial}).serial:null;
const statusText:Record<WristSerialStatus,string>={
 idle:"未连接",requesting:"选择串口",connected:"已连接，等待校准",calibrating:"静止校准中",
 "heading-required":"等待确认起始姿势",ready:"正在跟随",fault:"跟随已停止",
};
const issues:Record<string,string>={
 "serial-read-failed":"串口读取中断，请断开后重新连接。",
 "serial-disconnected":"设备已拔出，请重新连接。",
 "no-serial-data":"没有收到数据。请确认板子运行手腕程序，并关闭其他串口工具。",
 "device-time-gap":"采样中断，已暂停跟随。请重新连接后校准。",
 "sample-timeout":"数据超时，已停止跟随。请重新连接后校准。",
 "invalid-or-sensor-fault":"设备数据异常，请确认选中了装有手腕程序的 XIAO。",
};
type Props={scene:React.RefObject<AtlasScene|null>;open:boolean;toggle:()=>void;close:()=>void;hand:()=>void;onHand:boolean};
export default function WristControl({scene,open,toggle,close,hand,onHand}:Props){
 const [state,setState]=useState<WristSerialStatus>("idle"),[paused,setPaused]=useState(false),[error,setError]=useState("");
 const [progress,setProgress]=useState(0),[feedback,setFeedback]=useState("");
 const support=!!api();
 const ref=useRef<WristSerialSession|null>(null),frozen=useRef(false);
 const timeout=useRef<ReturnType<typeof setTimeout>|null>(null);
 const clear=()=>{
   scene.current?.clearOrientation();frozen.current=false;setPaused(false);setProgress(0);setFeedback("");
 };
 const pageExit=useEffectEvent(()=>{
   const session=ref.current;ref.current=null;void session?.dispose();setState("idle");clear();
 });
 useEffect(()=>{
  function blur(){
    if(!document.hidden||ref.current?.getStatus()!=="ready")return;
    frozen.current=true;setPaused(true);
  }
  function leave(){pageExit()}
  document.addEventListener("visibilitychange",blur);window.addEventListener("pagehide",leave);
  return ()=>{
    document.removeEventListener("visibilitychange",blur);window.removeEventListener("pagehide",leave);
    if(timeout.current)clearTimeout(timeout.current);
    const s=ref.current;ref.current=null;void s?.dispose();
  };
 },[]);
 useEffect(()=>{
  if(state!=="calibrating")return;
  const t=setInterval(()=>setProgress(ref.current?.progress??0),80);return()=>clearInterval(t);
 },[state]);
 function connect(){
  const serial=api();if(!serial)return;
  setError("");clear();
  void ref.current?.dispose();
  const session=new WristSerialSession({
    requestPort:()=>selectWristPort(serial)
  },q=>{
    if(ref.current!==session||frozen.current||document.hidden)return;
    // Scene.orient snapshots the most recent orientation, then renders once per frame.
    scene.current?.orient(q);
  },()=>{if(ref.current===session)clear()},(next,reason)=>{
    if(ref.current!==session)return;
    setState(next);
    if(next==="fault")setError(issues[reason]??"连接异常，已停止跟随。");
    if(next==="idle"&&reason)setError(explainWristConnection(reason));
    if(next==="heading-required")setProgress(100);
  });
  ref.current=session;void session.connect();
 }
 async function disconnect(){
  const session=ref.current;ref.current=null;clear();setError("");
  await session?.dispose();if(!ref.current)setState("idle");
 }
 function center(){
   if(!ref.current?.recenter())return;
   clear();setProgress(100);setFeedback("已设为新的起始姿势");
   if(timeout.current)clearTimeout(timeout.current);timeout.current=setTimeout(()=>setFeedback(""),2200);
 }
 const live=state==="ready"&&!paused,connected=!["requesting","idle","fault"].includes(state);
 return <div className="at-device">
  <button type="button" className={"at-connect"+(open?" active":"")} onClick={toggle} aria-expanded={open} aria-label="手腕控制">
   <Icon name="hand" size={17}/><span>{live?"手腕跟随":paused?"已暂停":"手腕控制"}</span><i className={live?"live":state==="fault"?"error":connected?"wait":""}/>
  </button>
  {open&&<section className="at-fly at-wrist" aria-label="XIAO 手腕控制">
   <div className="at-fly-title"><b>手腕控制</b><button className="at-icon" title="收起控制面板" onClick={close}><Icon name="close"/></button></div>
   <div className="at-hardware">
    <div className="at-pcb" aria-hidden="true"><i/><span>＋</span><em/></div>
    <div><b>XIAO nRF52840 Sense Plus</b><p role="status">{paused?"已暂停，画面保持不动":statusText[state]}</p></div>
   </div>
   <button className="at-row-link" onClick={hand}><Icon name="hand"/><span>{onHand?"重新查看右手骨骼":"切换到右手骨骼演示"}</span><Icon name="right" size={15}/></button>
   {!support?<p className="at-alert">这个浏览器不支持 Web Serial。请用电脑上的 Chrome 或 Edge 打开当前页面，连接数据线后再点连接。</p>:
   <div className="at-pairing">
    <p>{state==="idle"?"用数据线接入板子，点击连接，在列表中选择 XIAO 的 USB 串口。":state==="requesting"?"在浏览器弹窗中选择这块板子。":state==="heading-required"?"抬手到舒适的起始姿势，再点下方按钮。":state==="calibrating"?"保持板子静止约 1 秒。移动时会重新计数。":state==="connected"?"先将板子平放在桌面，保持静止。":state==="ready"?paused?"恢复时会以当前手势重新归零。":"现在转动手腕，模型会跟着旋转。出现偏移时可以归零。":""}</p>
    {error&&<div className="at-alert" role="alert">{error}</div>}
    {state==="idle"&&!error.includes("烧录模式")&&<small>看到 XIAO-SENSE 小盘时，请轻按一次 RESET，等小盘消失后连接。</small>}
    {state==="calibrating"&&<div className="at-cal"><progress max={100} value={progress}/><span>{progress}/100</span></div>}
    {state==="idle"&&<button className="at-primary" onClick={connect}><Icon name="usb"/>连接 XIAO</button>}
    {state==="connected"&&<button className="at-primary" onClick={()=>ref.current?.calibrate()}>开始静止校准</button>}
    {state==="heading-required"&&<button className="at-primary" onClick={()=>ref.current?.heading()}>确认起始姿势并跟随</button>}
    {state==="ready"&&<><div className="at-inline">
     <button className="at-primary" onClick={()=>{if(paused)center();else{frozen.current=true;setPaused(true);setFeedback("")}}}>
      <Icon name={paused?"play":"mute"}/>{paused?"归零并恢复":"暂停跟随"}</button>
     {!paused&&<button className="at-secondary" onClick={center}><Icon name="locate"/>归零</button>}
    </div>{feedback&&<small role="status">{feedback}</small>}</>}
    {state!=="idle"&&<div className="at-inline">
     {state==="ready"&&<button className="at-text" onClick={()=>ref.current?.calibrate()}>重新校准</button>}
     <button className="at-text at-stop" onClick={disconnect}>{state==="requesting"?"取消":"断开连接"}</button>
    </div>}
   </div>}
   <div className="at-fine">只测相对转角。单块板无法测量手指弯曲或手部平移，水平朝向可能缓慢漂移。数据只在本机实时处理，不保存、不上传。不会触发切割。</div>
  </section>}
 </div>;
}
