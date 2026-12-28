import * as THREE from "three";
import { modelManifest } from "../data/modelManifest";
import { resolveStructureVisibility } from "../data/layerPolicy";
import type { AnatomyCommand, AnatomySystemId, AnatomyViewState, ControllerSnapshot, OpacityGroup, RegisteredStructure } from "../types";
import { AnatomyRegistry } from "./AnatomyRegistry";

const systemDefaults = Object.fromEntries(modelManifest.map((entry) => [entry.systemId, entry.preload])) as Record<AnatomySystemId, boolean>;
const opacityDefaults: Record<OpacityGroup, number> = { skin: 100, superficialMuscles: 100, deepMuscles: 100, skeleton: 100, organs: 100, internal: 100 };

export function createDefaultViewState(): AnatomyViewState {
  return { systemEnabled: { ...systemDefaults }, layerMode: "peel-inward", activeLayer: 1, side: "all", opacity: { ...opacityDefaults }, manuallyHidden: [], isolatedId: null, focusEnabled: false, focusOpacity: 18, selectedId: null };
}

function cloneState(state: AnatomyViewState): AnatomyViewState { return { ...state, systemEnabled: { ...state.systemEnabled }, opacity: { ...state.opacity }, manuallyHidden: [...state.manuallyHidden] }; }

interface MaterialState { opacity: number; transparent: boolean; depthWrite: boolean; side: THREE.Side; color?: THREE.Color; emissive?: THREE.Color; emissiveIntensity?: number; }

export class AnatomyStateController {
  private state = createDefaultViewState();
  private history: AnatomyViewState[] = [];
  private materialStates = new WeakMap<THREE.Material, MaterialState>();
  private preparedMeshes = new WeakSet<THREE.Mesh>();
  private disposed = false;
  private updateCount = 0;
  private lastAffectedMeshes = 0;
  private lastMergeKey = "";
  private lastMergeAt = 0;
  private notice: string | null = null;

  constructor(private registry: AnatomyRegistry, private onSnapshot: (snapshot: ControllerSnapshot) => void) {}

  get snapshot(): ControllerSnapshot { return { state: cloneState(this.state), canUndo: this.history.length > 0, updateCount: this.updateCount, lastAffectedMeshes: this.lastAffectedMeshes, unknownSideCount: this.registry.all().filter((item) => item.side === "unknown").length, notice: this.notice }; }
  getState(): AnatomyViewState { return cloneState(this.state); }

  dispatch(command: AnatomyCommand): void {
    if (this.disposed) return;
    if (command.type === "undo") return this.undo();
    if (command.type === "reset") return this.reset();
    if (command.type === "select") { this.state.selectedId = command.structureId; if (!command.structureId) this.state.focusEnabled = false; return this.apply(); }
    const mergeKey = command.type === "set-opacity" ? `opacity:${command.group}` : command.type === "set-layer" ? "layer" : "";
    this.recordHistory(Boolean("merge" in command && command.merge), mergeKey);
    switch (command.type) {
      case "set-system": this.state.systemEnabled[command.system] = command.enabled; break;
      case "set-layer": this.state.activeLayer = command.layer; break;
      case "set-layer-mode": this.state.layerMode = command.mode; break;
      case "set-side": this.state.side = command.side; break;
      case "set-opacity": this.state.opacity[command.group] = Math.max(0, Math.min(100, command.value)); break;
      case "set-focus": this.state.focusEnabled = command.enabled && Boolean(this.state.selectedId&&this.registry.all().find(item=>item.id===this.state.selectedId)?.capabilities.opacityAdjustable); break;
      case "isolate": this.state.isolatedId = command.structureId&&this.registry.all().find(item=>item.id===command.structureId)?.capabilities.isolatable?command.structureId:null; break;
      case "hide":
        if(!this.registry.all().find(item=>item.id===command.structureId)?.capabilities.hideable)break;
        if (!this.state.manuallyHidden.includes(command.structureId)) this.state.manuallyHidden.push(command.structureId);
        if (this.state.selectedId === command.structureId) { this.state.selectedId = null; this.state.focusEnabled = false; }
        if (this.state.isolatedId === command.structureId) this.state.isolatedId = null;
        break;
    }
    this.apply();
  }

  onRegistryChanged(): void { this.prepareMaterials(); if (this.state.isolatedId && !this.registry.all().some((item) => item.id === this.state.isolatedId)) { this.state.isolatedId = null; this.notice = "隔离目标已卸载，已自动退出隔离。"; } this.apply(); }
  removeModelReferences(modelId: string): void { const ids = new Set(this.registry.all().filter((item) => item.modelId === modelId).map((item) => item.id)); if (this.state.selectedId && ids.has(this.state.selectedId)) this.state.selectedId = null; if (this.state.isolatedId && ids.has(this.state.isolatedId)) this.state.isolatedId = null; this.state.manuallyHidden = this.state.manuallyHidden.filter((id) => !ids.has(id)); }

  private prepareMaterials(): void {
    this.registry.all().forEach((structure) => structure.meshes.forEach((mesh) => {
      if (this.preparedMeshes.has(mesh)) return;
      const source = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const clones = source.map((material) => material.clone());
      clones.forEach((material) => this.materialStates.set(material, this.captureMaterial(material)));
      mesh.material = Array.isArray(mesh.material) ? clones : clones[0];
      this.preparedMeshes.add(mesh);
    }));
  }

  private captureMaterial(material: THREE.Material): MaterialState {
    const standard = material as THREE.MeshStandardMaterial;
    return { opacity: material.opacity, transparent: material.transparent, depthWrite: material.depthWrite, side: material.side, color: standard.color?.clone(), emissive: standard.emissive?.clone(), emissiveIntensity: standard.emissiveIntensity };
  }

  private apply(): void {
    this.prepareMaterials();
    let affected = 0;
    this.registry.all().forEach((structure) => {
      const result = resolveStructureVisibility(structure, this.state);
      structure.visibilityState = { systemEnabled: this.state.systemEnabled[structure.system], layerVisible: result.reason !== "layer-filtered", manuallyHidden: this.state.manuallyHidden.includes(structure.id), sideVisible: result.reason !== "side-filtered", isolated: this.state.isolatedId === structure.id, isolationAffected: result.reason === "isolation-filtered", loaded: structure.loadingState === "loaded", selected: this.state.selectedId === structure.id, hiddenReason: result.reason };
      structure.meshes.forEach((mesh) => {
        if (mesh.visible !== result.visible) { mesh.visible = result.visible; affected++; }
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        materials.forEach((material) => {
          const original = this.materialStates.get(material); if (!original) return;
          const opacity = original.opacity * result.opacity;
          if (Math.abs(material.opacity - opacity) > 0.001 || material.transparent !== (opacity < 0.999 || original.transparent)) affected++;
          material.opacity = opacity; material.transparent = opacity < 0.999 || original.transparent; material.depthWrite = opacity >= 0.999 ? original.depthWrite : false; material.side = original.side; material.needsUpdate = true;
        });
      });
    });
    this.lastAffectedMeshes = affected; this.updateCount++; this.onSnapshot(this.snapshot);
  }

  private recordHistory(merge: boolean, key: string): void {
    const now = Date.now();
    if (!(merge && key && this.lastMergeKey === key && now - this.lastMergeAt < 800)) { this.history.push(cloneState(this.state)); if (this.history.length > 40) this.history.shift(); }
    this.lastMergeKey = key; this.lastMergeAt = now;
  }
  private undo(): void { const previous = this.history.pop(); if (!previous) return; this.state = cloneState(previous); this.apply(); }
  private reset(): void { this.recordHistory(false, ""); this.state = createDefaultViewState(); this.notice = null; this.apply(); }
  dispose(): void { this.disposed = true; this.history = []; this.onSnapshot = () => {}; }
}
