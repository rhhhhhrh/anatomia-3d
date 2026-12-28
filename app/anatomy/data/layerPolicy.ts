import type { AnatomyLayer, AnatomyViewState, HiddenReason, LayerMode, RegisteredStructure, StructureSide, VisibilityResolution } from "../types";

export const layerOrder: readonly AnatomyLayer[] = [0, 1, 2, 3, 4, 5, 6];
export const layerNames: Record<AnatomyLayer, string> = { 0: "全部关闭", 1: "皮肤", 2: "浅层肌肉", 3: "深层肌肉", 4: "骨骼", 5: "内部器官", 6: "精细系统" };

export function isLayerVisible(structureLayer: AnatomyLayer, activeLayer: AnatomyLayer, mode: LayerMode): boolean {
  if (activeLayer === 0) return false;
  return mode === "cumulative" ? structureLayer <= activeLayer : structureLayer >= activeLayer;
}

export function isSideVisible(side: StructureSide, filter: AnatomyViewState["side"]): boolean {
  if (filter === "all" || side === "unknown" || side === "midline" || side === "bilateral") return true;
  return side === filter;
}

export function resolveStructureVisibility(structure: Pick<RegisteredStructure, "id" | "system" | "layer" | "side" | "loadingState">, state: AnatomyViewState): VisibilityResolution {
  let reason: HiddenReason | null = null;
  if (structure.loadingState !== "loaded") reason = "not-loaded";
  else if (state.manuallyHidden.includes(structure.id)) reason = "manually-hidden";
  else if (state.isolatedId && state.isolatedId !== structure.id) reason = "isolation-filtered";
  else if (!state.systemEnabled[structure.system]) reason = "system-disabled";
  else if (!isSideVisible(structure.side, state.side)) reason = "side-filtered";
  else if (!isLayerVisible(structure.layer, state.activeLayer, state.layerMode)) reason = "layer-filtered";
  const baseOpacity = state.opacity[opacityGroupFor(structure.system)] / 100;
  const opacity = state.focusEnabled && state.selectedId && state.selectedId !== structure.id ? Math.min(baseOpacity, state.focusOpacity / 100) : baseOpacity;
  return { visible: reason === null, reason, opacity };
}

export function opacityGroupFor(system: RegisteredStructure["system"]): keyof AnatomyViewState["opacity"] {
  if (system === "skin" || system === "superficialMuscles" || system === "deepMuscles" || system === "skeleton" || system === "organs") return system;
  return "internal";
}

/** Compatibility helper retained for phase 1 tests. */
export function computeVisibility(state: { manuallyHidden: boolean; systemEnabled: boolean; layerVisible: boolean; isolated?: boolean }): boolean { return !state.manuallyHidden && state.systemEnabled && state.layerVisible; }
