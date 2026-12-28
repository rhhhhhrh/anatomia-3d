import { isLayerVisible } from "../data/layerPolicy";
import type { FlowVisibilityContext, RegisteredFlowPath } from "../data/flowTypes";

export function resolveFlowPathVisibility(path: RegisteredFlowPath, context: FlowVisibilityContext): boolean {
  const { anatomy, flow, loadedSystems } = context;
  if (path.calibrationStatus === "invalid" || path.calibrationStatus === "uncalibrated") return false;
  if (!flow.enabled || !path.enabled || !flow.loops[path.loop]) return false;
  if (!isLayerVisible(6, anatomy.activeLayer, anatomy.layerMode)) return false;
  if (path.requiredSystems.some((system) => !loadedSystems.has(system) || !anatomy.systemEnabled[system])) return false;
  if (path.relatedStructureIds.some((id) => anatomy.manuallyHidden.includes(id))) return false;
  if (anatomy.isolatedId && !path.relatedStructureIds.includes(anatomy.isolatedId)) return false;
  return true;
}

export function oxygenationColor(value: RegisteredFlowPath["oxygenation"]): number {
  return value === "oxygenated" ? 0xe24b55 : value === "deoxygenated" ? 0x3f77c5 : value === "mixed" ? 0x8d65a8 : 0x8a9690;
}
export function vesselColor(value: RegisteredFlowPath["vesselType"]): number {
  return value === "artery" ? 0xd84b52 : value === "vein" ? 0x4779b8 : value === "heart" ? 0xb7434f : 0x8d65a8;
}
