"use client";
import {useEffect,useRef,useState} from 'react';
import {CameraControlCard} from '../components/CameraControlCard';
import './workspace.css';
import type {CameraWorkspaceScene} from '../anatomy/dissection/input/camera/CameraWorkspaceScene';

export default function CameraWorkspace(){
 const canvas=useRef<HTMLCanvasElement>(null),scene=useRef<CameraWorkspaceScene|null>(null);const[error,setError]=useState('');
 useEffect(()=>{let gone=false;const abort=new AbortController();void import('../anatomy/dissection/input/camera/CameraWorkspaceScene').then(({CameraWorkspaceScene})=>{if(gone||!canvas.current)return;try{scene.current=new CameraWorkspaceScene(canvas.current);}catch(e){setError('轻量场景初始化失败：'+String(e));}});void fetch('/api/build-identity',{signal:abort.signal,cache:'no-store'}).then(r=>r.json()).then(id=>{if(canvas.current&&!gone)Object.assign(canvas.current.dataset,id);}).catch(e=>{if(e.name!=='AbortError')setError('版本身份读取失败');});return()=>{gone=true;abort.abort();window.dispatchEvent(new CustomEvent('anatomia-camera-stop'));scene.current?.dispose();scene.current=null;};},[]);
 return <main className="cameraWorkspace" style={{minHeight:'100dvh',padding:16,background:'#e7efeb',color:'#214e3e'}}><header><h1>ANATOMIA · 轻量摄像头操作台</h1><p>独立候选刀具与有限台面；仅悬空移动，不切割。请空手操作，不持真实刀具。</p><p>原人体页面的摄像头超时尚未解决。本入口不加载人体模型或血流。</p><a href="/">返回人体查看器（将卸载本操作台）</a></header><div style={{display:'flex',flexWrap:'wrap',gap:16,marginTop:16}}><section style={{position:'relative',flex:'1 1 420px',height:'65dvh',minHeight:300}}><canvas ref={canvas} data-anatomia-canvas aria-label="轻量摄像头刀具画布" style={{display:'block',width:'100%',height:'100%',borderRadius:12}}/></section><aside style={{flex:'0 1 370px',maxWidth:'100%',maxHeight:'75dvh',overflowY:'auto'}}><CameraControlCard/><p>默认实际右手。①准备 → ②手动开启 → 稳定展示一只张开手后③校准 → ④返回鼠标。Esc退出工具。候选资产未医学审核。</p><p>鼠标可移动刀具；本操作台所有输入均禁止提交切口。摄像头失踪、遮挡或身份不确定须重新确认。</p>{error&&<p role="alert">{error}</p>}</aside></div></main>;
}
