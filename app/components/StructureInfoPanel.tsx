"use client";

import { anatomySystems } from "../anatomy/data/anatomySystems";
import type { AnatomyCommand, ControllerSnapshot, ModelRuntimeStatus, RegisteredStructure, SceneDiagnostics } from "../anatomy/types";
import type { FlowSnapshot } from "../anatomy/data/flowTypes";
import type { ClippingSnapshot } from "../anatomy/clipping/clippingTypes";
import type { SpeciesDefinition } from "../anatomy/species/SpeciesManifest";
import { anatomyKnowledgeGraph } from "../anatomy/knowledge/relations/KnowledgeGraph";
import { MeasurementTool } from "../anatomy/knowledge/clinical/MeasurementTool";
import { PrintPreparationMode } from "../anatomy/knowledge/clinical/PrintPreparationMode";
import { getTissueProperty,tissueTypeForSystem } from "../anatomy/dissection/tissue/TissueProperty";

interface Props { species:SpeciesDefinition; structure: RegisteredStructure | null; controller: ControllerSnapshot; diagnostics: SceneDiagnostics | null; onCommand: (command: AnatomyCommand) => void; flow: FlowSnapshot; clipping: ClippingSnapshot; statuses: Record<string, ModelRuntimeStatus>; recentErrors: string[]; }

export function StructureInfoPanel({ species,structure, controller, diagnostics, onCommand, flow, clipping, statuses, recentErrors }: Props) {
  const isolated = Boolean(controller.state.isolatedId), focused = controller.state.focusEnabled;
  const knowledge=anatomyKnowledgeGraph.forStructure(species.id,structure),measurement=structure?new MeasurementTool().measure(structure):null,print=structure?new PrintPreparationMode().analyze(structure):null;
  const tissue=structure?getTissueProperty(tissueTypeForSystem(structure.system)):null;
  const copyDiagnostics = async () => {
    const report = { url: window.location.href, pageSize: { width: window.innerWidth, height: window.innerHeight }, canvasCount: document.querySelectorAll("canvas").length, rendererInfo: diagnostics, loadedModels: Object.values(statuses).filter((status) => status.state === "loaded"), registryStructures: diagnostics?.registryStructures ?? 0, selectedStructure: structure?.id ?? null, layer: { active: controller.state.activeLayer, mode: controller.state.layerMode }, isolation: controller.state.isolatedId, flow: { state: flow.state, activePaths: flow.activePaths }, clipping, recentRuntimeErrors: recentErrors, currentTime: new Date().toISOString() };
    await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
  };
  return <aside className="infoPanel">
    {structure ? <>
      <div className="infoLabel">当前结构</div><h1>{structure.nameZh}</h1><div className="latin">{structure.nameEn}</div>
      <span className="placeholderTag">{structure.isPlaceholder ? "占位模型" : `${structure.assetLevel?.toUpperCase() ?? "CANDIDATE"} · 技术测试`}</span>
      <div className="structureActions">{structure.capabilities.opacityAdjustable&&<button className={focused ? "active" : ""} onClick={() => onCommand({ type: "set-focus", enabled: !focused })}>{focused ? "退出聚焦" : "聚焦查看"}</button>}{structure.capabilities.isolatable&&<button className={isolated ? "active" : ""} onClick={() => onCommand({ type: "isolate", structureId: isolated ? null : structure.id })}>{isolated ? "退出隔离" : "隔离显示"}</button>}{structure.capabilities.hideable&&<button className="danger" onClick={() => onCommand({ type: "hide", structureId: structure.id })}>隐藏当前结构</button>}</div>
      <dl><div><dt>当前物种</dt><dd>{species.commonNameZh} / {species.commonNameEn}</dd></div><div><dt>完整度</dt><dd>{species.completeness}</dd></div><div><dt>所属系统</dt><dd>{anatomySystems[structure.system].nameZh}</dd></div><div><dt>层级</dt><dd>Layer {structure.layer}</dd></div><div><dt>位置</dt><dd>{structure.location}</dd></div><div><dt>模型来源</dt><dd>{structure.modelSource}</dd></div><div><dt>资源等级</dt><dd>{structure.assetLevel ?? (structure.isPlaceholder ? "placeholder" : "candidate")}</dd></div>{structure.license && <div><dt>授权</dt><dd>{structure.license}</dd></div>}{structure.representationId && <div><dt>Representation ID</dt><dd>{structure.representationId}</dd></div>}{structure.fmaId && <div><dt>FMA ID</dt><dd>{structure.fmaId}</dd></div>}<div><dt>节点名称</dt><dd className="nodeName">{structure.nodeName}</dd></div></dl>
      <section><h3>当前结构能力</h3><p>Selectable {structure.capabilities.selectable?"✓":"✗"} · Opacity {structure.capabilities.opacityAdjustable?"✓":"✗"} · Peel {structure.capabilities.peelable&&species.capability.tools.peel?"✓":"✗"} · Blood Flow {species.capability.animation.bloodFlow?"✓":"✗"}</p></section>
      <section><h3>结构说明</h3><p>{structure.description}</p></section>{structure.attribution && <section><h3>资源署名</h3><p>{structure.attribution}</p></section>}
      {knowledge&&<section className="learningCard"><h3>学习卡片</h3><p>{knowledge.summary}</p><h4>位置</h4><p>{knowledge.location}</p><h4>功能</h4><ul>{knowledge.functions.map(item=><li key={item}>{item}</li>)}</ul><h4>连接与相邻结构</h4><p>{knowledge.relations.length?knowledge.relations.map(item=>anatomyKnowledgeGraph.get(species.id,item.target)?.nameZh??item.target).join("、"):"当前没有已审核关系"}</p><h4>学习重点</h4><ul>{knowledge.learningPoints.map(item=><li key={item}>{item}</li>)}</ul>{knowledge.misconceptions.length>0&&<><h4>常见错误认识</h4><ul>{knowledge.misconceptions.map(item=><li key={item}>{item}</li>)}</ul></>}<h4>知识来源</h4>{knowledge.sources.map(item=><p key={item.title}>{item.title} · {item.reviewed?"已审核":"待医学审核"}</p>)}</section>}
      {tissue&&<section><h3>模拟组织属性</h3><p>{tissue.tissueType} · hardness {tissue.hardness} · resistance {tissue.cutResistance} · elasticity {tissue.elasticity}</p><small>{tissue.operationHint} 所有数值仅为交互模拟参数，不是医学标准。</small></section>}
      {measurement&&<section><h3>模型测量</h3><p>宽 {measurement.width.toFixed(1)} × 高 {measurement.height.toFixed(1)} × 深 {measurement.depth.toFixed(1)} mm</p><small>来自当前模型世界坐标 BoundingBox，不代表标准医学尺寸。</small></section>}
      {print&&<section><h3>3D 打印准备</h3><p>{print.printable?"当前网格可进入 STL 导出准备。":"当前结构尚不适合直接打印。"}</p>{print.issues.map(issue=><p key={issue}>· {issue}</p>)}<button disabled={!print.exportReady}>准备导出 STL（接口）</button></section>}
      {flow.selectedPaths.length > 0 && <section><h3>相关血流方向</h3>{flow.selectedPaths.map((flowPath) => <div className="flowPathInfo" key={flowPath.id}><b>{flowPath.nameZh}</b><p>{flowPath.from} → {flowPath.to}</p></div>)}</section>}
    </> : <div className="empty"><span className="emptyIcon">◇</span><h2>选择一个结构</h2><p>点击三维模型查看信息；被剖切掉的交点不会被选中。</p></div>}
    {controller.notice && <div className="notice">{controller.notice}</div>}
    {process.env.NODE_ENV !== "production" && diagnostics && <details className="diagnostics"><summary>开发诊断</summary><button onClick={() => void copyDiagnostics()}>复制诊断报告</button><pre>{JSON.stringify({ diagnostics, clipping }, null, 2)}</pre></details>}
  </aside>;
}
