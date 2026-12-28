import * as THREE from "three";
import {CameraRenderBudget} from '../dissection/input/camera/CameraRenderBudget';
import {CameraRenderQuality} from '../dissection/input/camera/CameraRenderQuality';
import {StraightStrokeInputBridge} from "../dissection/subcell/StraightStrokeInputBridge";
import {SingleLayerBlindIncision,type BlindCut} from "../dissection/subcell/SingleLayerBlindIncision";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { modelManifest } from "../data/modelManifest";
import type { AnatomyCommand, AnatomySystemId, ControllerSnapshot, ModelRuntimeStatus, RegisteredStructure, SceneDiagnostics } from "../types";
import type { FlowCommand, FlowSnapshot } from "../data/flowTypes";
import { BloodFlowAnimator } from "../animation/BloodFlowAnimator";
import { AnatomyModelLoader } from "./AnatomyModelLoader";
import { AnatomyRegistry } from "./AnatomyRegistry";
import { AnatomyStateController } from "./AnatomyStateController";
import { disposeObject } from "./disposeObject";
import { ClippingController } from "../clipping/ClippingController";
import type { ClippingCommand, ClippingSnapshot } from "../clipping/clippingTypes";
import type { ModelManifestEntry, StandardView } from "../types";
import { ExplosionController } from "../interaction/ExplosionController";
import { SimulationEngine } from "../dissection/SimulationEngine";
import { MouseInput } from "../dissection/input/MouseInput";
import type { SurgicalToolType } from "../dissection/tools/SurgicalTool";
import { CameraController } from "../camera/CameraController";
import { ToolTransformController } from "../dissection/tools/ToolTransformController";
import {LayerPeelingAnimator} from "../interaction/LayerPeelingAnimator";
import {RealScalpelInteractionController} from "../dissection/RealScalpelInteractionController";
import {ExperimentalContiguousTissueAsset} from "../dissection/ExperimentalContiguousTissueAsset";
import {LayeredIncisionCoordinator} from "../dissection/incision/LayeredIncisionCoordinator";
import {ExperimentalMultilayerTissueAsset} from "../dissection/ExperimentalMultilayerTissueAsset";
import type {ScalpelBladeId} from "../dissection/tools/ScalpelBladeProfiles";

export interface AnatomySceneCallbacks { onModelStatus: (status: ModelRuntimeStatus) => void; onSelect: (structure: RegisteredStructure | null) => void; onRegistryChange: (structures: RegisteredStructure[]) => void; onDiagnostics: (diagnostics: SceneDiagnostics) => void; onControllerSnapshot: (snapshot: ControllerSnapshot) => void; onFlowSnapshot: (snapshot: FlowSnapshot) => void; onClippingSnapshot: (snapshot: ClippingSnapshot) => void; }
export interface AnatomySceneOptions { missingOnceSystems?: readonly AnatomySystemId[]; manifest?: readonly ModelManifestEntry[]; bloodFlowAvailable?: boolean; speciesId?:string; }

export class AnatomyScene {
  private cameraUiAbort=new AbortController();
  private cameraPreparationGeneration=0;
  private cameraPreparationRequest='';
  private professionalAssetsReady:Promise<unknown>=Promise.resolve();
  private cancelCameraPreparation(reason:string){const requestId=this.cameraPreparationRequest;this.cameraPreparationRequest='';this.cameraPreparationGeneration++;if(requestId)window.dispatchEvent(new CustomEvent('anatomia-camera-prepared',{detail:{requestId,ready:false,reason}}));}
  private cameraPrepareCommand=(event:Event)=>{const d=(event as CustomEvent<{kind:string;requestId:string}>).detail;if(d.kind==='cancel'){if(d.requestId===this.cameraPreparationRequest)this.cancelCameraPreparation('准备已取消，请重新点击①。');return;}if(d.kind==='prepare')void this.prepareCameraWorkbench(d.requestId);};
  private async prepareCameraWorkbench(requestId:string){
    if(this.disposed||!requestId)return;this.cancelCameraPreparation('新的准备操作已替代旧请求。');const generation=this.cameraPreparationGeneration;this.cameraPreparationRequest=requestId;
    await this.professionalAssetsReady;
    if(this.disposed||generation!==this.cameraPreparationGeneration||this.cameraPreparationRequest!==requestId)return;
    this.cameraPreparationRequest='';
    this.realScalpel.cancelCameraTeaching('camera-preparation-reset');
    if(this.experimentalTissue)this.setExperimentalTissue(false);
    if(this.subcell)this.closeSubcell();
    this.handleSubcellCommand(new CustomEvent('anatomia-subcell-command',{detail:{kind:'open'}}));
    if(this.subcell)this.handleSubcellCommand(new CustomEvent('anatomia-subcell-command',{detail:{kind:'arm'}}));
    const ready=!!this.subcellBridge&&this.realScalpel.snapshot().enabled&&!this.realScalpel.b0aInputDiagnostics()?.error;
    window.dispatchEvent(new CustomEvent('anatomia-camera-prepared',{detail:{requestId,ready,reason:ready?'刀具与测试台已准备好，请点击②开启摄像头。':'准备未完成，请退出其他工具后重试。摄像头未开启。'}}));
  }
  private cameraRenderBudget = new CameraRenderBudget();
  private cameraRenderTimes: number[] = [];
  private cameraRenderQuality:CameraRenderQuality;
  private scene = new THREE.Scene(); private camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100); private renderer: THREE.WebGLRenderer; private controls: OrbitControls;
  private registry = new AnatomyRegistry(); private loader = new AnatomyModelLoader(this.registry); private raycaster = new THREE.Raycaster(); private pointer = new THREE.Vector2(); private downPoint = new THREE.Vector2();
  private resizeObserver: ResizeObserver; private frameId = 0; private disposed = false; private selected: RegisteredStructure | null = null; private highlight = new THREE.Color(0x3e8b70);
  private models = new Map<string, THREE.Group>(); private statuses = new Map<string, ModelRuntimeStatus>(); private inflight = new Map<string, Promise<void>>(); private requestIds = new Map<string, number>(); private desiredVisibility = new Map<AnatomySystemId, boolean>();
  private diagnosticFrame = 0;
  private missingOnceSystems: Set<AnatomySystemId>;
  private controller: AnatomyStateController;
  private flowAnimator: BloodFlowAnimator;
  private clipping: ClippingController;
  private lastFrameTime = performance.now();
  private manifest: readonly ModelManifestEntry[];
  private modelBySystem: Map<AnatomySystemId, ModelManifestEntry>;
  private bloodFlowAvailable: boolean;
  private explosion = new ExplosionController();
  private simulation:SimulationEngine;
  private detachSimulationInput:(()=>void)|null=null;
  private professionalCamera:CameraController;
  private toolTransform:ToolTransformController;
  private peeling=new LayerPeelingAnimator();
  private realScalpel:RealScalpelInteractionController;
  private workbenchVisibility=new Map<THREE.Group,boolean>();
  private workbenchCamera:{position:THREE.Vector3;target:THREE.Vector3;min:number;max:number}|null=null;
  setHandDisplay(enabled:boolean):void{if(this.disposed)return;this.realScalpel.hand.setDisplayEnabled(enabled);}
  private experimentalTissue:ExperimentalMultilayerTissueAsset|ExperimentalContiguousTissueAsset|null=null;
  private subcellBridge:StraightStrokeInputBridge|null=null;
  private subcell:SingleLayerBlindIncision|null=null;
  private subcellSaved:{position:THREE.Vector3;target:THREE.Vector3;min:number;max:number;visibility:Map<THREE.Group,boolean>}|null=null;
  private subcellCommand=(event:Event)=>this.handleSubcellCommand(event);
  private handleSubcellCommand(event:Event){if(this.disposed)return;const command=(event as CustomEvent<{kind:string;cut?:BlindCut}>).detail;
    if(command.kind==="open"){if(this.experimentalTissue){this.subcellStatus("请先关闭 v1/v2 实验台");return;}if(this.subcell)return;this.disableSurgicalTools();this.professionalCamera.cancel();this.subcellSaved={position:this.camera.position.clone(),target:this.controls.target.clone(),min:this.controls.minDistance,max:this.controls.maxDistance,visibility:new Map()};this.models.forEach(group=>{this.subcellSaved!.visibility.set(group,group.visible);group.visible=false;});this.subcell=new SingleLayerBlindIncision();this.subcell.group.rotation.x=-Math.PI/2;this.subcell.group.position.set(0,.8,.2);this.scene.add(this.subcell.group);this.controls.minDistance=.15;this.controls.maxDistance=4;this.professionalCamera.moveTo(new THREE.Vector3(0,.98,.4),new THREE.Vector3(0,.8,.2),.35);this.subcellStatus("B0a 独立单层原型：参数生成，不与鼠标刀/IMU联动");}
    else if(command.kind==="close")this.closeSubcell();
    else if(command.kind==="arm"&&this.subcell&&!this.subcellBridge){if(this.subcell.snapshot().committed){this.subcellStatus("请先撤销参数切口");return;}this.registry.register(this.subcell.structure());this.controller.onRegistryChanged();this.emitRegistry();this.subcellBridge=new StraightStrokeInputBridge(this.subcell,reason=>this.subcellStatus(reason));this.realScalpel.setStraightBridge(this.subcellBridge);this.selectSurgicalTool("scalpel");const frameError=this.realScalpel.b0aInputDiagnostics?.().error;this.subcellStatus(frameError?"刀具输入已阻止："+frameError:"台面实际frame初握姿：Alt+左键定点下压，松Alt横拖，松左键提交；最大5mm");}
    else if(command.kind==="reposition"&&this.subcellBridge){this.subcellStatus(this.realScalpel.repositionB0aTool()?"已取消pending并按实际刀具frame重新放置；Alt+左键下压，松Alt横拖，松左键提交":"重新放置被阻止：请先退出IMU或检查候选刀具frame");}
    else if(command.kind==="disarm"&&this.subcellBridge){this.releaseSubcellBridge();this.subcellStatus("已取消pending并退出录制");}
    else if(this.subcell&&command.kind==="cut"&&command.cut){if(this.subcellBridge){this.subcellStatus("录制模式不允许参数提交");return;}const result=this.subcell.apply(command.cut);this.subcellStatus((result.ok?"已生成真实局部几何：":"拒绝且保留原几何：")+result.reason);}
    else if(this.subcell&&(command.kind==="undo"||command.kind==="reset")){if(this.subcellBridge){if(command.kind==="undo")this.realScalpel.undo();else this.realScalpel.reset();}else this.subcell.undo();this.subcellStatus("已恢复原网格/清除pending");}
  };
  private subcellStatus(reason:string){if(this.disposed)return;window.dispatchEvent(new CustomEvent("anatomia-subcell-state",{detail:{open:!!this.subcell,reason,armed:!!this.subcellBridge,bridge:this.subcellBridge?.snapshot()??null,snapshot:this.subcell?.snapshot()??null}}));}
  private releaseSubcellBridge(){if(!this.subcellBridge)return;this.realScalpel.disable(true);this.simulation.tools.setEnabled(false);this.toolTransform.setEnabled(false);this.attachLegacySimulationInput();this.realScalpel.setStraightBridge(null);this.subcellBridge.dispose();this.subcellBridge=null;this.registry.unregisterModel("experimental-subcell-b0a");this.controller.onRegistryChanged();this.emitRegistry();}
  private closeSubcell(){if(!this.subcell)return;this.releaseSubcellBridge();this.professionalCamera.cancel();this.subcell.dispose();this.subcell=null;const saved=this.subcellSaved;this.subcellSaved=null;if(saved){saved.visibility.forEach((visible,group)=>group.visible=visible);this.camera.position.copy(saved.position);this.controls.target.copy(saved.target);this.controls.minDistance=saved.min;this.controls.maxDistance=saved.max;this.controls.update();}this.subcellStatus("已关闭单层原型");}
  private bladeRequestGeneration=0;

  constructor(private canvas: HTMLCanvasElement, private callbacks: AnatomySceneCallbacks, options: AnatomySceneOptions = {}) {
    this.manifest = options.manifest ?? modelManifest;
    this.modelBySystem = new Map(this.manifest.map((entry) => [entry.systemId, entry]));
    this.bloodFlowAvailable = options.bloodFlowAvailable ?? true;
    this.missingOnceSystems = new Set(options.missingOnceSystems ?? []);
    this.controller = new AnatomyStateController(this.registry, (snapshot) => { this.callbacks.onControllerSnapshot(snapshot); this.flowAnimator?.setAnatomyState(snapshot.state, this.registry.all()); this.emitDiagnostics(); });
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); this.renderer.outputColorSpace = THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.05; this.renderer.shadowMap.enabled = true;this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    this.cameraRenderQuality=new CameraRenderQuality(this.renderer);
    this.camera.position.set(0, 0.2, 8); this.controls = new OrbitControls(this.camera, canvas); this.controls.enableDamping = true; this.controls.enablePan = true; this.controls.minDistance = 3.5; this.controls.maxDistance = 15;
    this.controls.mouseButtons.LEFT=THREE.MOUSE.ROTATE;this.controls.mouseButtons.MIDDLE=THREE.MOUSE.PAN;this.controls.mouseButtons.RIGHT=THREE.MOUSE.PAN;
    this.professionalCamera=new CameraController(this.camera,this.controls);
    this.scene.add(new THREE.HemisphereLight(0xf4f7f5, 0x50605a, 1.35));const key=new THREE.DirectionalLight(0xfff7ed,3.1);key.position.set(4,6,5);key.castShadow=true;key.shadow.mapSize.set(2048,2048);key.shadow.bias=-.00008;const fill=new THREE.DirectionalLight(0xdcecff,1.45);fill.position.set(-4,2,3);const rim=new THREE.DirectionalLight(0xffffff,1.8);rim.position.set(-2,4,-5);this.scene.add(key,fill,rim);
    this.flowAnimator = new BloodFlowAnimator(this.scene, callbacks.onFlowSnapshot); this.flowAnimator.setAnatomyState(this.controller.getState(), this.registry.all());
    this.clipping = new ClippingController(this.renderer, this.scene, this.camera, this.controls, canvas, callbacks.onClippingSnapshot);
    this.simulation=new SimulationEngine(this.scene,options.speciesId??"human");this.professionalAssetsReady=this.simulation.tools.loadProfessionalAssets();
    this.simulation.bindInteraction(()=>this.registry.all());
    this.attachLegacySimulationInput();
    this.toolTransform=new ToolTransformController(this.scene,this.camera,this.controls,canvas);
    this.realScalpel=new RealScalpelInteractionController(this.scene,this.camera,canvas,this.controls,()=>this.registry.all(),options.speciesId??"human");
    this.manifest.filter((entry)=>entry.preload).forEach((entry)=>this.controller.dispatch({type:"set-system",system:entry.systemId,enabled:true}));
    this.manifest.forEach((entry) => { this.statuses.set(entry.id, { id: entry.id, state: "idle", progress: 0, message: "尚未加载", source: entry.path, requestId: 0 }); this.desiredVisibility.set(entry.systemId, entry.preload); });
    canvas.addEventListener("pointerdown", this.onPointerDown); canvas.addEventListener("pointerup", this.onPointerUp);canvas.addEventListener("dblclick",this.onDoubleClick); this.resizeObserver = new ResizeObserver(this.resize); this.resizeObserver.observe(canvas.parentElement ?? canvas); this.resize();window.addEventListener("anatomia-subcell-command",this.subcellCommand); window.addEventListener('anatomia-camera-prepare',this.cameraPrepareCommand,{signal:this.cameraUiAbort.signal});this.animate();
  }

  async preload(): Promise<void> { await Promise.allSettled(this.manifest.filter((entry) => entry.enabled && entry.preload).map((entry) => this.loadSystem(entry.systemId))); this.fitToModels(); }
  async loadSystem(system: AnatomySystemId): Promise<void> {
    const entry = this.modelBySystem.get(system); if (!entry || !entry.enabled || this.disposed) return;
    this.desiredVisibility.set(system, true);
    if (this.models.has(entry.id)) { this.setSystemVisible(system, true); return; }
    const existing = this.inflight.get(entry.id); if (existing) return existing;
    const requestId = (this.requestIds.get(entry.id) ?? 0) + 1; this.requestIds.set(entry.id, requestId);
    const shouldFailOnce = this.missingOnceSystems.delete(system);
    const requestEntry = shouldFailOnce ? { ...entry, path: `/assets/models/anatomy/placeholders/__missing_once_${entry.id}.glb` } : entry;
    const fallbackEntry = entry.fallbackPlaceholderPath ? { ...entry, path: entry.fallbackPlaceholderPath, quality: "placeholder" as const, assetLevel: "placeholder" as const, placeholder: true } : null;
    const task = this.loader.load(requestEntry, requestId, (status) => this.acceptStatus(status)).catch(async () => {
      if (!fallbackEntry || this.disposed || this.requestIds.get(entry.id) !== requestId) throw new Error("Model load failed");
      const group = await this.loader.load(fallbackEntry, requestId, (status) => this.acceptStatus(status));
      this.acceptStatus({ id: entry.id, state: "loaded", progress: 100, message: "BodyParts3D 骨骼候选模型加载失败，当前已回退到架构测试占位模型。", source: fallbackEntry.path, requestId });
      return group;
    }).then((group) => {
      if (this.disposed || this.requestIds.get(entry.id) !== requestId) { disposeObject(group); return; }
      group.visible = !this.experimentalTissue&&!this.subcell;if(this.subcell)this.subcellSaved?.visibility.set(group,true); if(this.experimentalTissue)this.workbenchVisibility.set(group,true); this.models.set(entry.id, group); this.scene.add(group); this.fitAllModels(); this.controller.onRegistryChanged(); this.syncClipping(); this.emitRegistry(); this.fitToModels();
    }).catch(() => {}).finally(() => { if (this.requestIds.get(entry.id) === requestId) this.inflight.delete(entry.id); this.emitDiagnostics(); });
    this.inflight.set(entry.id, task); this.emitDiagnostics(); return task;
  }
  retrySystem(system: AnatomySystemId): Promise<void> { const entry = this.modelBySystem.get(system); if (entry) { this.requestIds.set(entry.id, (this.requestIds.get(entry.id) ?? 0) + 1); this.inflight.delete(entry.id); this.statuses.set(entry.id, { id: entry.id, state: "idle", progress: 0, message: "准备重试", source: entry.path, requestId: this.requestIds.get(entry.id)! }); } return this.loadSystem(system); }
  setSystemVisible(system: AnatomySystemId, visible: boolean): void { this.desiredVisibility.set(system, visible); this.controller.dispatch({ type: "set-system", system, enabled: visible }); const entry = this.modelBySystem.get(system); if (!entry) return; if (!this.models.has(entry.id) && visible) void this.loadSystem(system); if (this.selected?.system === system && !visible) this.select(null); }
  dispatch(command: AnatomyCommand): void {if(command.type==="set-layer"){const state=this.controller.getState();this.peeling.transition(this.registry.all(),state.activeLayer,command.layer,state.layerMode,()=>{this.controller.dispatch(command);this.syncSelectionFromController();});return;} this.controller.dispatch(command); this.syncSelectionFromController(); if (command.type === "reset") { this.clipping.dispatch({type:"reset"}); this.resetView(); this.flowAnimator.dispatch({type:"set-enabled",enabled:false});this.flowAnimator.dispatch({type:"set-loop",loop:"systemic",enabled:true});this.flowAnimator.dispatch({type:"set-loop",loop:"pulmonary",enabled:true});this.flowAnimator.dispatch({type:"set-color-mode",mode:"oxygenation"});this.flowAnimator.dispatch({type:"set-quality",quality:"medium"});this.flowAnimator.dispatch({type:"set-directions",enabled:false});this.flowAnimator.dispatch({type:"set-speed",speed:1});this.flowAnimator.dispatch({type:"restart"}); } }
  dispatchFlow(command: FlowCommand): void { if (!this.bloodFlowAvailable) { this.flowAnimator.dispatch({type:"set-enabled",enabled:false}); return; } this.flowAnimator.dispatch(command); this.syncClipping(); this.emitDiagnostics(); }
  dispatchClipping(command: ClippingCommand): void { this.clipping.dispatch(command); this.emitDiagnostics(); }
  unloadSystem(system: AnatomySystemId): void { const entry = this.modelBySystem.get(system); if (!entry) return; this.desiredVisibility.set(system, false); this.requestIds.set(entry.id, (this.requestIds.get(entry.id) ?? 0) + 1); const model = this.models.get(entry.id); if (model) { this.scene.remove(model); this.models.delete(entry.id); } this.controller.removeModelReferences(entry.id); if (this.selected?.modelId === entry.id) this.select(null); this.registry.unregisterModel(entry.id); if (model) disposeObject(model); this.controller.onRegistryChanged(); this.syncClipping(); const status = { id: entry.id, state: "unloaded" as const, progress: 0, message: "模型已卸载并释放资源", source: entry.path, requestId: this.requestIds.get(entry.id)! }; this.statuses.set(entry.id, status); this.callbacks.onModelStatus(status); this.emitRegistry(); this.emitDiagnostics(); }
  resetView(): void { this.setStandardView("perspective"); }
  focusStructure(id:string):void{const target=this.registry.all().find(item=>item.id===id);if(!target)return;this.select(target);const box=new THREE.Box3();target.meshes.forEach(mesh=>box.expandByObject(mesh,true));this.professionalCamera.focus(box);}
  setExplosion(percent:number):void{this.explosion.apply(this.registry.all(),percent);this.syncClipping();}
  selectSurgicalTool(type:SurgicalToolType):void{if(this.disposed)return;if(this.subcell&&(!this.subcellBridge||type!=="scalpel")){this.subcellStatus("B0a 仅显式录制模式支持scalpel");return;}
    // Arming immediately after opening must finish the workbench's 350ms move,
    // not cancel halfway and leave the finite reference plane outside the view.
    if(this.subcellBridge&&this.professionalCamera.isMoving)this.professionalCamera.update(1);
    this.professionalCamera.cancel();this.controls.update();this.simulation.tools.setEnabled(true);this.simulation.selectTool(type);this.toolTransform.attach(this.simulation.tools.current().root);this.detachSimulationInput?.();this.detachSimulationInput=null;this.toolTransform.setEnabled(false);this.realScalpel.enable(this.simulation.tools.current());}
  disableSurgicalTools():void{if(this.disposed)return;this.cancelCameraPreparation('已退出准备，请重新点击①。');this.realScalpel.finishAndDisable();this.simulation.tools.setEnabled(false);this.toolTransform.setEnabled(false);this.attachLegacySimulationInput();}
  undoSurfaceIncision():void{this.realScalpel.undo();}
  resetSurfaceIncisions():void{this.realScalpel.reset();}
  async setScalpelBlade(id:ScalpelBladeId):Promise<void>{
    if(this.disposed)return;
    const generation=++this.bladeRequestGeneration,tool=this.simulation.tools.get("scalpel"),session=this.realScalpel.inputSessionId;
    await this.simulation.tools.setScalpelBlade(id);
    if(this.disposed||generation!==this.bladeRequestGeneration||session!==this.realScalpel.inputSessionId||!this.simulation.tools.isEnabled()||!this.realScalpel.snapshot().enabled)return;
    if(!tool||this.simulation.tools.get("scalpel")!==tool||this.simulation.tools.current()!==tool)return;
    this.realScalpel.enable(tool);this.realScalpel.refreshDiagnostics();
  }
  setScalpelDepthLock(value:number):void{this.realScalpel.setDepthLock(value);}
  calibrateScalpelPressure():void{this.realScalpel.calibratePressureZero();}
  setExperimentalTissue(enabled:boolean,version:"v1"|"v2"="v1"):void{if(this.disposed)return;if(enabled&&this.subcell)this.closeSubcell();if(enabled&&this.experimentalTissue&&((this.experimentalTissue instanceof ExperimentalContiguousTissueAsset)!==(version==="v2"))){this.realScalpel.reset();this.realScalpel.setLayeredCoordinator(null);this.registry.unregisterModel(this.experimentalTissue instanceof ExperimentalContiguousTissueAsset?"experimental-contiguous-v2":"experimental-tissue");this.experimentalTissue.dispose();this.experimentalTissue=null;}if(enabled&&!this.experimentalTissue){const asset=version==="v2"?new ExperimentalContiguousTissueAsset():new ExperimentalMultilayerTissueAsset();if(asset instanceof ExperimentalContiguousTissueAsset)this.realScalpel.setLayeredCoordinator(new LayeredIncisionCoordinator(asset));this.experimentalTissue=asset;if(!this.workbenchCamera){this.workbenchCamera={position:this.camera.position.clone(),target:this.controls.target.clone(),min:this.controls.minDistance,max:this.controls.maxDistance};this.models.forEach(group=>{this.workbenchVisibility.set(group,group.visible);group.visible=false});}asset.group.rotation.x=-Math.PI/2;asset.group.position.set(0,.8,.2);this.scene.add(asset.group);asset.structures().forEach(structure=>this.registry.register(structure));this.controller.onRegistryChanged();this.emitRegistry();const box=new THREE.Box3().setFromObject(asset.group);const center=box.getCenter(new THREE.Vector3());this.controls.minDistance=.15;this.controls.maxDistance=4;this.professionalCamera.moveTo(center.clone().add(new THREE.Vector3(0,1.2,1.1)),center,.35);this.syncClipping();}else if(!enabled&&this.experimentalTissue){this.realScalpel.reset();this.realScalpel.setLayeredCoordinator(null);this.registry.unregisterModel(this.experimentalTissue instanceof ExperimentalContiguousTissueAsset?"experimental-contiguous-v2":"experimental-tissue");this.experimentalTissue.dispose();this.experimentalTissue=null;this.controller.onRegistryChanged();this.emitRegistry();this.syncClipping();this.workbenchVisibility.forEach((visible,group)=>{group.visible=visible});this.workbenchVisibility.clear();if(this.workbenchCamera){const saved=this.workbenchCamera;this.controls.minDistance=saved.min;this.controls.maxDistance=saved.max;this.professionalCamera.moveTo(saved.position,saved.target,.35);this.workbenchCamera=null}else this.fitToModels();}}
  setToolTransformMode(mode:"translate"|"rotate"):void{this.toolTransform.setMode(mode);}
  saveView():void{this.professionalCamera.save();}
  restoreSavedView():void{this.professionalCamera.restore();}
  setStandardView(view: StandardView): void { this.fitToModels(view); }
  fitToModels(view: StandardView = "perspective"): void {
    // Late formal-model loads must not move the active experimental workbench camera.
    if(this.experimentalTissue||this.subcell)return;
    const visible=this.registry.all().filter((structure)=>structure.meshes.some((mesh)=>mesh.visible));
    // Full-body shells are the stable camera reference. Candidate systems can
    // contain detached helper/outlier meshes which must not push the camera
    // hundreds of body lengths away. Fall back to skeleton, then all systems
    // for partial species that do not provide a skin/body shell.
    const skin=visible.filter((structure)=>structure.system==="skin");
    const skeleton=visible.filter((structure)=>structure.system==="skeleton");
    const reference=skin.length?skin:skeleton.length?skeleton:visible;
    const box=new THREE.Box3();let found=false;reference.forEach((structure)=>structure.meshes.forEach((mesh)=>{if(!mesh.visible)return;box.expandByObject(mesh,true);found=true;}));
    if(!found||box.isEmpty())return;const center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3()),perspective=size.x>Math.max(size.y,size.z)*1.5?[0,.45,1] as const:[1,.28,1] as const,direction=({front:[0,0,1],back:[0,0,-1],left:[-1,0,0],right:[1,0,0],top:[0,1,0],bottom:[0,-1,0],perspective,oblique:[1,.7,1]} as const)[view];
    const dir=new THREE.Vector3(...direction).normalize(),verticalFov=THREE.MathUtils.degToRad(this.camera.fov),horizontalFov=2*Math.atan(Math.tan(verticalFov/2)*Math.max(.1,this.camera.aspect));
    const distance=Math.max(size.y/(2*Math.tan(verticalFov/2)),size.x/(2*Math.tan(horizontalFov/2)),size.z*1.4,.05)*1.2;
    this.controls.target.copy(center);this.camera.position.copy(center).addScaledVector(dir,distance);this.controls.minDistance=Math.max(.01,distance*.2);this.controls.maxDistance=Math.max(2,distance*12);this.camera.near=Math.max(.001,distance/100);this.camera.far=Math.max(100,distance*20);this.camera.updateProjectionMatrix();this.controls.update();
  }
  private acceptStatus(status: ModelRuntimeStatus): void { if (this.disposed || this.requestIds.get(status.id) !== status.requestId) return; this.statuses.set(status.id, status); this.callbacks.onModelStatus(status); this.emitDiagnostics(); }
  private emitRegistry(): void { this.callbacks.onRegistryChange(this.registry.all()); this.fitToModels(); }
  private syncClipping(): void { this.clipping.syncTargets(this.registry.all(), this.flowAnimator.getClippableObjects()); }
  private fitAllModels(): void { this.models.forEach((model) => { if (model.parent !== this.scene) this.scene.add(model); }); }
  private attachLegacySimulationInput():void{if(!this.detachSimulationInput)this.detachSimulationInput=this.simulation.tools.attachInput(new MouseInput(this.canvas,this.camera));}
  private onPointerDown = (event: PointerEvent) => { this.downPoint.set(event.clientX, event.clientY); };
  private onPointerUp = (event: PointerEvent) => { const end = this.pointer.set(event.clientX, event.clientY); if (this.downPoint.distanceTo(end) > 5) return; const rect = this.canvas.getBoundingClientRect(); this.pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1); this.raycaster.setFromCamera(this.pointer, this.camera); const roots = [...this.models.values()].filter((model) => model.visible); const hits = this.clipping.filterIntersections(this.raycaster.intersectObjects(roots, true).filter((item) => item.object.visible)); const selected=hits.map(hit=>this.registry.fromObject(hit.object)).find(item=>item?.capabilities.selectable)??null;this.select(selected); };
  private onDoubleClick=(event:MouseEvent)=>{const rect=this.canvas.getBoundingClientRect();this.pointer.set((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1);this.raycaster.setFromCamera(this.pointer,this.camera);const roots=[...this.models.values()].filter(model=>model.visible),hits=this.clipping.filterIntersections(this.raycaster.intersectObjects(roots,true).filter(item=>item.object.visible));const selected=hits.map(hit=>this.registry.fromObject(hit.object)).find(item=>item?.capabilities.selectable);if(selected)this.focusStructure(selected.id);};
  private select(next: RegisteredStructure | null): void { this.applySceneSelection(next); this.controller.dispatch({ type: "select", structureId: next?.id ?? null }); }
  private syncSelectionFromController(): void { const id = this.controller.snapshot.state.selectedId; const target = id ? this.registry.all().find((item) => item.id === id) ?? null : null; if (target?.id !== this.selected?.id) this.applySceneSelection(target); }
  private applySceneSelection(next: RegisteredStructure | null): void { if (this.selected) this.setHighlight(this.selected, false); this.selected = next; if (next) this.setHighlight(next, true); this.callbacks.onSelect(next); this.emitDiagnostics(); }
  private setHighlight(structure: RegisteredStructure, active: boolean): void { structure.meshes.forEach((mesh) => { const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]; materials.forEach((material) => { if (!(material instanceof THREE.MeshStandardMaterial) && !(material instanceof THREE.MeshPhysicalMaterial)) return; if (active) { material.userData.anatomiaEmissive ??= material.emissive.getHex(); material.userData.anatomiaEmissiveIntensity ??= material.emissiveIntensity; material.emissive.copy(this.highlight); material.emissiveIntensity = 0.75; } else { material.emissive.setHex(Number(material.userData.anatomiaEmissive ?? 0)); material.emissiveIntensity = Number(material.userData.anatomiaEmissiveIntensity ?? 1); } }); }); }
  private resize = () => { const parent = this.canvas.parentElement; if (!parent) return; const width = Math.max(1, parent.clientWidth), height = Math.max(1, parent.clientHeight); this.renderer.setSize(width, height, false); this.camera.aspect = width / height; this.camera.updateProjectionMatrix(); };
  private animate = () => { if (this.disposed) return; const now=performance.now(),delta=(now-this.lastFrameTime)/1000;this.lastFrameTime=now;this.flowAnimator.update(delta);this.professionalCamera.update(delta);this.peeling.update(delta);this.realScalpel.updateLayered();this.controls.update();
    const cameraActive=this.realScalpel.cameraHoverActive;
    if(cameraActive){this.canvas.dataset.cameraUpdateMs=String(performance.now()-now);this.canvas.dataset.cameraVisibleModels=JSON.stringify([...this.models].filter(([,model])=>model.visible).map(([id])=>id));}
    this.cameraRenderQuality.setActive(cameraActive);
    this.canvas.dataset.cameraRenderQuality=cameraActive?'bounded-0.5-dpr-no-shadow':'normal';
    this.canvas.dataset.actualPixelRatio=String(this.renderer.getPixelRatio());
    this.canvas.dataset.actualShadowsEnabled=String(this.renderer.shadowMap.enabled);
    if(this.cameraRenderBudget.shouldRender(now,this.realScalpel.cameraComputeInFlight,cameraActive)){
      const renderStart=performance.now();this.renderer.render(this.scene,this.camera);
      if(cameraActive){this.canvas.dataset.cameraRenderMs=String(performance.now()-renderStart);this.canvas.dataset.cameraDrawCalls=String(this.renderer.info.render.calls);this.canvas.dataset.cameraTriangles=String(this.renderer.info.render.triangles);}
      this.canvas.dataset.actualRenderCount=String(Number(this.canvas.dataset.actualRenderCount??0)+1);
      this.cameraRenderTimes.push(now);if(this.cameraRenderTimes.length>64)this.cameraRenderTimes.shift();
      this.canvas.dataset.recentRenderTimes=JSON.stringify(this.cameraRenderTimes);
    }else this.canvas.dataset.cameraRenderDeferredFrames=String(Number(this.canvas.dataset.cameraRenderDeferredFrames??0)+1);
    this.canvas.dataset.sceneUpdateAt=String(now);
    if (++this.diagnosticFrame % 30 === 0) this.emitDiagnostics(); this.frameId = window.requestAnimationFrame(this.animate); };
  private emitDiagnostics(): void { const values=[...this.statuses.values()],control=this.controller.snapshot,flow=this.flowAnimator?.getSnapshot(),clip=this.clipping?.snapshot;this.callbacks.onDiagnostics({loadedModels:this.models.size,loadingModels:values.filter((s)=>s.state==="loading").length,failedModels:values.filter((s)=>s.state==="error"||s.state==="missing").length,registryStructures:this.registry.all().length,sceneMeshes:this.scene.getObjectsByProperty("isMesh",true).length,selectableMeshes:this.registry.all().reduce((sum,item)=>sum+item.meshes.length,0),selectedStructure:this.selected?.id??null,geometries:this.renderer.info.memory.geometries,textures:this.renderer.info.memory.textures,renderCalls:this.renderer.info.render.calls,animationRunning:!this.disposed,canvasCount:document.querySelectorAll("canvas[data-anatomia-canvas]").length,stateUpdateCount:control.updateCount,lastAffectedMeshes:control.lastAffectedMeshes,unknownSideCount:control.unknownSideCount,flowEnabled:flow?.state.enabled??false,flowPlaying:flow?.state.playing??false,flowSpeed:flow?.state.speed??1,activeFlowPaths:flow?.activePaths??0,flowParticles:flow?.particleCount??0,flowDrawCalls:flow?.drawCalls??0,flowLastUpdateMs:flow?.lastUpdateMs??0,flowPageHidden:flow?.pageHidden??false,clippingMode:clip?.state.mode??"none",clippingEnabled:clip?.state.enabled??false,clippingPlane:clip?.plane??null,clippingMaterials:clip?.appliedMaterials??0,clippingMeshes:clip?.affectedMeshes??0,clippingFilteredIntersections:clip?.filteredIntersections??0}); }
  dispose(): void { if (this.disposed) return; this.cameraUiAbort.abort();this.cameraPreparationGeneration++;this.cameraPreparationRequest='';this.cameraRenderQuality.dispose();this.disposed=true;window.removeEventListener("anatomia-subcell-command",this.subcellCommand);this.subcellBridge?.dispose();this.subcellBridge=null;this.subcell?.dispose();this.subcell=null;this.subcellSaved?.visibility.clear();this.subcellSaved=null;window.cancelAnimationFrame(this.frameId);this.resizeObserver.disconnect();this.canvas.removeEventListener("pointerdown",this.onPointerDown);this.canvas.removeEventListener("pointerup",this.onPointerUp);this.canvas.removeEventListener("dblclick",this.onDoubleClick);this.detachSimulationInput?.();this.detachSimulationInput=null;this.realScalpel.dispose();this.experimentalTissue?.dispose();this.experimentalTissue=null;this.peeling.dispose();this.toolTransform.dispose();this.simulation.dispose();this.explosion.dispose();this.clipping.dispose();this.controls.dispose();this.loader.dispose();this.controller.dispose();this.flowAnimator.dispose();this.requestIds.forEach((id,key)=>this.requestIds.set(key,id+1));const disposed=new Set<object>();this.models.forEach((model)=>{this.scene.remove(model);disposeObject(model,disposed);});this.models.clear();this.registry.clear();this.renderer.dispose(); }
}




