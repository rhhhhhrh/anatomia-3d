"use client";
import {useState} from 'react';
import {isCameraTeachingApproved} from '../anatomy/dissection/input/camera/CameraTeachingApproval';
export function CameraTeachingPreparationPanel(){
 const[depth,setDepth]=useState(.5);const approved=isCameraTeachingApproved();
 return <section aria-label="摄像头教学切割准备"><h4>Camera cut preparation · 默认锁定</h4>
  <p role="status">{approved?'已获教学准备审批；仍需单手稳定确认与新鲜张开→捏合。':'切割锁定：真实右手 Hover 尚未验收，且未批准教学切割。默认仅悬空。'}</p>
  <button disabled={!approved}>显式启用教学切割（尚未解锁）</button>
  <label>教学深度参数 {Math.round(depth*100)}%（仅准备值，非真实毫米或力度）<input aria-label="教学深度准备值" type="range" min={.1} max={1} step={.05} value={depth} onChange={e=>setDepth(Number(e.target.value))}/></label>
  <p>仅独立 B0a 单层直线原型；稳定张开后新的捏合才可落刀。曲线、第二刀、换手、遮挡、旧帧、失焦均不可续切。当前按钮不会开摄像头、不会生成几何；滑块只保存本地准备参数。</p>
 </section>;
}
