import {defaultLook,minExposure,maxExposure,mode,setMode,standardAperture,type Look} from "./appearance";
import {Icon} from "./Icon";
import type {AtlasRenderer} from "./studio";

type Props={
 look:Look;change:(next:Look)=>void;close:()=>void;
 kind?:AtlasRenderer;retry:()=>void;hasLens?:boolean;
};

export function SunIcon(){
 return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" width="17" height="17" aria-hidden="true">
  <circle cx="12" cy="12" r="5"/><path d="M12 1v2.2M12 20.8V23M1 12h2.2M20.8 12H23M4.2 4.2 5.8 5.8M18.2 18.2l1.6 1.6M4.2 19.8l1.6-1.6M18.2 5.8l1.6-1.6"/>
  <path fill="currentColor" stroke="none" d="M12 7a5 5 0 0 0 0 10z"/>
 </svg>;
}
export function Lighting({look,change,close,kind,retry,hasLens}:Props){
 const style=mode(look);
 const lens=look.cinema&&!look.clay&&kind==="gpu"&&hasLens;
 const depth=Math.round((look.aperture??standardAperture)*100);
 const angle=Math.round(look.azimuth*180/Math.PI);
 const exposure=Math.round(look.exposure*100);
 return <section className="at-fly at-lighting" aria-label="光影设置">
   <div className="at-light-title"><b>光影设置</b>
     <button className="at-text" onClick={()=>change({...defaultLook})}>恢复默认</button>
     <button className="at-icon" aria-label="关闭光影设置" onClick={close}><Icon name="close" size={16}/></button>
   </div>
   <div className="at-light-switch" role="group" aria-label="显示风格">
     <button aria-pressed={style==="studio"} onClick={()=>change(setMode(look,"studio"))}>写实</button>
     <button aria-pressed={style==="cinema"} onClick={()=>change(setMode(look,"cinema"))}>电影</button>
     <button aria-pressed={style==="diagram"} onClick={()=>change(setMode(look,"diagram"))}>图解</button>
   </div>
   {look.realistic&&<div className="at-lens-choices">
     <div role="group" aria-label="相机投影">
       <button aria-pressed={!look.parallel} onClick={()=>change({...look,parallel:undefined})}>透视</button>
       <button aria-pressed={!!look.parallel} onClick={()=>change({...look,parallel:true})}>平行</button>
     </div>
     <button aria-pressed={!!look.clay} onClick={()=>change({...look,clay:look.clay?undefined:true})}>
       <span aria-hidden="true"/>单色模型</button>
   </div>}
   <p>{look.clay?"已隐藏颜色和纹理。旋转标本或移动光源，观察三维网格的起伏。":style==="cinema"?(lens?"暖色主光和冷色轮廓光。旋转或缩放时保持全景清晰。":"暖色主光和冷色轮廓光。当前设备或画幅下保留全景清晰。"):look.realistic?"模拟组织的表面纹理、透光和反射。":"简化光影，突出结构分界与选中的部位。"}</p>
   {lens&&<label className="at-light-control">
     <span>背景虚化</span><output>{depth?depth+"%":"关闭"}</output>
     <input className="at-range" title="仅在静止时生效，点击模型选择焦点" aria-label="背景虚化" type="range" min="0" max="100" step="1" value={depth} onChange={e=>change({...look,aperture:Number(e.target.value)/100})}/>
   </label>}
   <label className="at-light-control">
     <span>光源方向</span><output>{angle}°</output>
     <input className="at-range" aria-label="光源方向" type="range" min="-180" max="180" step="1" value={angle} onChange={e=>change({...look,azimuth:Number(e.target.value)*Math.PI/180})}/>
   </label>
   <label className="at-light-control">
     <span>亮度</span><output>{exposure}%</output>
     <input className="at-range" aria-label="画面亮度" type="range" min={minExposure*100} max={maxExposure*100} step="1" value={exposure} onChange={e=>change({...look,exposure:Number(e.target.value)/100})}/>
   </label>
   <footer>{kind==="cpu"?<>三维兼容模式<button className="at-text" onClick={retry}>重试显卡加速</button></>:kind==="gpu"?"WebGL 2 加速":"正在准备三维视图"}</footer>
 </section>;
}
