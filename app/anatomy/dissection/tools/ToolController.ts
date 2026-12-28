import * as THREE from "three";
import type { InputAdapter, ToolInputState } from "../input/InputAdapter";
import { Scalpel } from "./Scalpel";
import { Forceps } from "./Forceps";
import { Probe } from "./Probe";
import { Scissors } from "./Scissors";
import {ProfessionalToolAssetLoader} from "./ProfessionalToolAssetLoader";
import {activeProfessionalToolAssets} from "./ProfessionalToolAssetManifest";
import type { SurgicalTool, SurgicalToolType } from "./SurgicalTool";
import type {ScalpelBladeId} from "./ScalpelBladeProfiles";

export class ToolController {
  private tools = new Map<SurgicalToolType, SurgicalTool>();
  private activeType: SurgicalToolType = "probe";
  private unsubscribe: (() => void) | null = null;
  private enabled = false;
  private inputObservers = new Set<(state: ToolInputState) => void>();
  private professionalLoader:ProfessionalToolAssetLoader;

  constructor(private scene?: THREE.Scene,professionalLoader=new ProfessionalToolAssetLoader()) {
    this.professionalLoader=professionalLoader;
    this.register(new Scalpel()); this.register(new Forceps()); this.register(new Probe()); this.register(new Scissors());
    this.select("probe"); this.setEnabled(false);
  }
  async loadProfessionalAssets(){const initial=activeProfessionalToolAssets.filter(record=>record.kind!=="hand"&&(!record.id.includes("phase11-scalpel")||record.id.includes("blade10")));const results=await Promise.allSettled(initial.map(async record=>{const tool=this.get(record.kind as SurgicalToolType);if(!tool)return null;try{return await this.professionalLoader.upgrade(tool,record)}catch(error){if((error as DOMException).name!=="AbortError")tool.root.userData.professionalAsset={id:record.id,license:record.licenseId,fallback:true,reason:"load-failed"};return null}}));return results}
  register(tool: SurgicalTool) { this.tools.get(tool.type)?.dispose(); this.tools.set(tool.type, tool); this.scene?.add(tool.root); tool.setVisible(this.enabled && tool.type === this.activeType); }
  select(type: SurgicalToolType) { const previous=this.tools.get(this.activeType);if(previous&&previous.type!==type)this.professionalLoader.invalidate(previous);const tool = this.tools.get(type); if (!tool) throw new Error(`Unknown tool: ${type}`); this.activeType = type; this.tools.forEach((item, key) => { item.setVisible(this.enabled && key === type); item.setActive(false); }); return tool; }
  setEnabled(enabled: boolean) { this.enabled = enabled; this.tools.forEach((item, key) => item.setVisible(enabled && key === this.activeType)); }
  isEnabled() { return this.enabled; }
  activate(active: boolean) { this.current().setActive(active); }
  current() { return this.tools.get(this.activeType)!; }
  get(type: SurgicalToolType) { return this.tools.get(type) ?? null; }
  async setScalpelBlade(id:ScalpelBladeId){const tool=this.get("scalpel");if(!(tool instanceof Scalpel))return;this.professionalLoader.invalidate(tool);tool.setBlade(id);tool.setFallbackVisible(true);const record=activeProfessionalToolAssets.find(item=>item.kind==="scalpel"&&item.id.includes(`blade${id}`));if(!record)return;try{await this.professionalLoader.upgrade(tool,record)}catch(error){if((error as DOMException).name!=="AbortError"){tool.setFallbackVisible(true);tool.root.userData.professionalAsset={id:record.id,license:record.licenseId,fallback:true,reason:"load-failed"}}}}
  onInput(listener: (state: ToolInputState) => void) { this.inputObservers.add(listener); return () => this.inputObservers.delete(listener); }
  attachInput(adapter: InputAdapter) { this.unsubscribe?.(); this.unsubscribe = adapter.onChange((state) => this.applyInput(state)); adapter.connect(); return () => { this.unsubscribe?.(); this.unsubscribe = null; adapter.disconnect(); }; }
  applyInput(state: ToolInputState) { const tool = this.current(); tool.moveTo(state.position); tool.rotateTo(state.rotation); tool.setActive(this.enabled && state.active); const snapshot = { ...state, active: this.enabled && state.active, position: state.position.clone(), rotation: state.rotation.clone() }; this.inputObservers.forEach((listener) => listener(snapshot)); }
  dispose() { this.unsubscribe?.(); this.inputObservers.clear(); this.tools.forEach((tool) => { this.scene?.remove(tool.root); tool.dispose(); }); this.tools.clear(); this.professionalLoader.dispose(); }
}
