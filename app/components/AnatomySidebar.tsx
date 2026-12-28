import type { ReactNode } from "react";
import { anatomySystems } from "../anatomy/data/anatomySystems";
import { layerNames } from "../anatomy/data/layerPolicy";
import { modelBySystem } from "../anatomy/data/modelManifest";
import type { AnatomyCommand, AnatomyLayer, AnatomySystemId, ControllerSnapshot, ModelRuntimeStatus, OpacityGroup, RegisteredStructure } from "../anatomy/types";
import type { SpeciesCapability } from "../anatomy/species/SpeciesCapability";
import { enabledSystems } from "../anatomy/species/SpeciesCapability";
import type { SpeciesId } from "../anatomy/species/SpeciesManifest";
import { frogModelManifest, ratModelManifest } from "../anatomy/data/modelManifest";

interface Props {
  capability:SpeciesCapability;
  speciesName?: string;
  speciesId?: SpeciesId;
  controller: ControllerSnapshot;
  structures: RegisteredStructure[];
  statuses: Record<string, ModelRuntimeStatus>;
  onCommand: (command: AnatomyCommand) => void;
  onLoad: (system: AnatomySystemId) => void;
  onUnload: (system: AnatomySystemId) => void;
  onRetry: (system: AnatomySystemId) => void;
  flowControls: ReactNode;
  clippingControls: ReactNode;
}
const opacityLabels: Record<OpacityGroup, string> = { skin:"皮肤", superficialMuscles:"浅层肌肉", deepMuscles:"深层肌肉", skeleton:"骨骼", organs:"器官", internal:"其他内部系统" };
const groups: {name:string;ids:AnatomySystemId[]}[] = [
  {name:"基础结构",ids:["skin","superficialMuscles","deepMuscles","skeleton"]},
  {name:"内部系统",ids:["organs","respiratory","digestive","urinary"]},
  {name:"精细系统",ids:["heart","arteries","veins","nervous","lymphatic"]},
];
const stateLabel=(status:ModelRuntimeStatus|undefined,loaded:boolean)=>
  status?.state==="loading"?`加载 ${status.progress}%`:
  status?.state==="error"||status?.state==="missing"?"加载失败":
  loaded?"已加载":"勾选后加载";

export function AnatomySidebar({capability,speciesName="人体",speciesId="human",controller,structures,statuses,onCommand,onLoad,onUnload,onRetry,flowControls,clippingControls}:Props){
  const {state}=controller;
  const availableSystems=enabledSystems(capability);
  const fallbackMessage=Object.values(statuses).find(status=>status.message.includes("回退"))?.message;
  const toggleSystem=(id:AnatomySystemId,enabled:boolean,loaded:boolean,status?:ModelRuntimeStatus)=>{
    onCommand({type:"set-system",system:id,enabled});
    if(enabled&&!loaded&&status?.state!=="loading"){
      if(status?.state==="error"||status?.state==="missing") onRetry(id); else onLoad(id);
    }
  };
  return <aside className="sidebar" aria-label="解剖控制栏">
    <div className="sideBrand"><span>A</span><div><b>ANATOMIA</b><small>3D 解剖学习工作区</small></div></div>
    <div className="placeholderNotice"><b>{speciesName} · Capability 驱动</b><p>这里只显示当前物种声明可用的 candidate 系统；候选模型未经医学审核。</p>{fallbackMessage&&<p className="fallbackWarning">{fallbackMessage}</p>}</div>
    {capability.tools.peel&&<details className="toolSection" open><summary><span>解剖层级</span><em>Layer {state.activeLayer}</em></summary><div className="toolBody">
      <div className="segmented"><button className={state.layerMode==="peel-inward"?"active":""} onClick={()=>onCommand({type:"set-layer-mode",mode:"peel-inward"})}>向内剥离</button><button className={state.layerMode==="cumulative"?"active":""} onClick={()=>onCommand({type:"set-layer-mode",mode:"cumulative"})}>累积显示</button></div>
      <label className="rangeRow"><span>层级 {state.activeLayer} · {layerNames[state.activeLayer]}</span><input aria-label="解剖层级" type="range" min="0" max="6" step="1" value={state.activeLayer} onInput={e=>onCommand({type:"set-layer",layer:Number(e.currentTarget.value) as AnatomyLayer,merge:true})}/></label>
      <div className="layerTicks">{([0,1,2,3,4,5,6] as AnatomyLayer[]).map(layer=><button aria-label={`切换到层级 ${layer}`} className={state.activeLayer===layer?"active":""} key={layer} onClick={()=>onCommand({type:"set-layer",layer})}>{layer}</button>)}</div>
      <select aria-label="人体侧别" value={state.side} onChange={e=>onCommand({type:"set-side",side:e.target.value as typeof state.side})}><option value="all">完整人体</option><option value="left">仅左侧</option><option value="right">仅右侧</option></select>
      <button className="secondaryButton" onClick={()=>onCommand({type:"set-layer",layer:1})}>重置层级</button>
    </div></details>}
    <details className="toolSection" open><summary><span>{speciesName}可用系统</span><em>{structures.length} 个结构</em></summary><div className="toolBody systemGroups">{groups.map(group=>({...group,ids:group.ids.filter(id=>!availableSystems||availableSystems.includes(id))})).filter(group=>group.ids.length).map(group=><section key={group.name}><h3>{group.name}</h3>{group.ids.map(id=>{
      const speciesEntries=speciesId==="frog"?frogModelManifest:speciesId==="rat"?ratModelManifest:null;
      const entry=speciesEntries?.find(value=>value.systemId===id)??modelBySystem.get(id),expectedId=entry?.id??id;
      const system=anatomySystems[id], items=structures.filter(item=>item.system===id), status=Object.values(statuses).find(value=>value.id===expectedId), loaded=items.length>0;
      return <div className="compactSystem" key={id}>
        <label><input type="checkbox" checked={state.systemEnabled[id]} onChange={e=>toggleSystem(id,e.target.checked,loaded,status)}/><i style={{background:system.defaultColor}}/><span>{system.nameZh}</span><small className={`assetState ${status?.state==="loading"?"loading":""}`}>{stateLabel(status,loaded)}</small></label>
        <details><summary aria-label={`${system.nameZh}资源操作`}>•••</summary><div className="resourceMenu">
          <b>{system.nameZh}</b><small>{loaded?`${items.length} 个结构已载入`:"模型尚未载入"}</small>
          <button disabled={status?.state==="loading"} onClick={()=>status?.state==="error"||status?.state==="missing"?onRetry(id):onLoad(id)}>{status?.state==="loading"?"正在加载…":loaded?"重新加载":"立即加载"}</button>
          {loaded&&<button className="dangerText" onClick={()=>onUnload(id)}>卸载模型</button>}
          <code>{entry?.path}</code>
        </div></details>
      </div>;
    })}</section>)}</div></details>
    {capability.tools.opacity&&<details className="toolSection"><summary><span>显示效果</span><em>透明度</em></summary><div className="toolBody">{(Object.keys(opacityLabels) as OpacityGroup[]).filter(group=>group==="internal"?availableSystems.some(id=>["heart","arteries","veins","respiratory","digestive","nervous","urinary","lymphatic"].includes(id)):group==="organs"?capability.systems.organs:capability.systems[group]).map(group=><label className="rangeRow compact" key={group}><span>{opacityLabels[group]} <b>{state.opacity[group]}%</b></span><input aria-label={`${opacityLabels[group]}透明度`} type="range" min="0" max="100" value={state.opacity[group]} onInput={e=>onCommand({type:"set-opacity",group,value:Number(e.currentTarget.value),merge:true})}/></label>)}</div></details>}
    <details className="toolSection"><summary><span>血液循环</span><em>教学演示</em></summary><div className="embeddedControl">{flowControls}</div></details>
    {(capability.tools.standardClipping||capability.tools.freeClipping)&&<details className="toolSection"><summary><span>剖切查看</span><em>开放剖切</em></summary><div className="embeddedControl">{clippingControls}</div></details>}
    <div className="sidebarActions">{capability.tools.undo&&<button disabled={!controller.canUndo} onClick={()=>onCommand({type:"undo"})}>恢复上一步</button>}{capability.tools.reset&&<button onClick={()=>onCommand({type:"reset"})}>恢复全部</button>}</div>
  </aside>;
}
