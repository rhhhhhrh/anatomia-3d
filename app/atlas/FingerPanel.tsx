import {fingerNames,handPoses,type FingerValues} from "./articulation";
import {Icon} from "./Icon";

type Props={
 left:boolean; values:FingerValues;
 change:(v:FingerValues,animate?:boolean)=>void;
 switchSide:(id:string)=>void; close:()=>void;
};

export function FingerPanel({left,values,change,switchSide,close}:Props){
 return <section className="at-fingers at-scroll" aria-label="手指演示">
   <div className="at-fly-title">
     <b><Icon name="hand"/>手指演示</b>
     <button className="at-icon" aria-label="收起手指演示" onClick={close}><Icon name="close"/></button>
   </div>
   <div className="at-bend-choices">
     <div className="at-bend-tabs">{(["hand","hand-left"] as const).map((id,i)=>
      <button key={id} aria-pressed={left===!!i} onClick={()=>switchSide(id)}>{i?"左手":"右手"}</button>)}</div>
     <div className="at-bend-tabs">{([["open","原姿"],["pinch","捏合"],["fist","握拳"]] as const).map(([key,title])=>
      <button key={key} aria-pressed={handPoses[key].every((v,i)=>values[i]===v)} onClick={()=>change(handPoses[key],true)}>{title}</button>)}
     </div>
   </div>
   <div className="at-finger-rows">
     {fingerNames.map((name,i)=><label key={name}>
       <span>{name}</span>
       <input type="range" aria-label={name+"弯曲"} min="0" max="100" step="1" className="at-range" value={Math.round(values[i]*100)}
        onChange={e=>{const next:[number,number,number,number,number]=[...values];next[i]=Number(e.target.value)/100;change(next)}}/>
       <output>{Math.round(values[i]*100)}%</output>
     </label>)}
   </div>
   <p>手指弯曲由滑块演示，百分比表示演示进度。XIAO 只控制整体转动。</p>
   <button className="at-secondary" onClick={close}>返回结构详情</button>
 </section>;
}
