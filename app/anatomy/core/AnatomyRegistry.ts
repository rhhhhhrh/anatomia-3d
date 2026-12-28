import * as THREE from "three";
import { computeVisibility } from "../data/layerPolicy";
import type { AnatomySystemId, RegisteredStructure } from "../types";

export class AnatomyRegistry {
  private structures = new Map<string, RegisteredStructure>();
  private meshToStructure = new WeakMap<THREE.Object3D, RegisteredStructure>();

  register(structure: RegisteredStructure): RegisteredStructure {
    const existing = this.structures.get(structure.id);
    if (existing) {
      for (const mesh of structure.meshes) if (!existing.meshes.includes(mesh)) { existing.meshes.push(mesh); this.meshToStructure.set(mesh, existing); }
      return existing;
    }
    this.structures.set(structure.id, structure);
    structure.meshes.forEach((mesh) => this.meshToStructure.set(mesh, structure));
    return structure;
  }
  fromObject(object: THREE.Object3D | null): RegisteredStructure | null { let current = object; while (current) { const found = this.meshToStructure.get(current); if (found) return found; current = current.parent; } return null; }
  all(): RegisteredStructure[] { return [...this.structures.values()]; }
  bySystem(system: AnatomySystemId): RegisteredStructure[] { return this.all().filter((item) => item.system === system); }
  setSystemEnabled(system: AnatomySystemId, enabled: boolean): void { this.bySystem(system).forEach((item) => { item.visibilityState.systemEnabled = enabled; this.applyVisibility(item); }); }
  setLayerVisible(structure: RegisteredStructure, visible: boolean): void { structure.visibilityState.layerVisible = visible; this.applyVisibility(structure); }
  setManuallyHidden(structure: RegisteredStructure, hidden: boolean): void { structure.visibilityState.manuallyHidden = hidden; this.applyVisibility(structure); }
  applyVisibility(structure: RegisteredStructure): void { const visible = computeVisibility(structure.visibilityState); structure.meshes.forEach((mesh) => { mesh.visible = visible; }); }
  unregisterModel(modelId: string): RegisteredStructure[] { const removed: RegisteredStructure[] = []; for (const [id, item] of this.structures) { if (item.modelId !== modelId) continue; removed.push(item); this.structures.delete(id); } this.rebuildWeakMap(); return removed; }
  restoreInitialState(): void { this.all().forEach((item) => { item.visibilityState = { systemEnabled: true, layerVisible: true, manuallyHidden: false, sideVisible: true, isolated: false, isolationAffected: false, loaded: true, selected: false, hiddenReason: null }; item.meshes.forEach((mesh) => { mesh.visible = item.initialVisible; mesh.position.copy(item.originalPosition); mesh.scale.copy(item.originalScale); mesh.quaternion.copy(item.originalQuaternion); }); }); }
  clear(): void { this.structures.clear(); this.meshToStructure = new WeakMap(); }
  private rebuildWeakMap(): void { this.meshToStructure = new WeakMap(); this.all().forEach((item) => item.meshes.forEach((mesh) => this.meshToStructure.set(mesh, item))); }
}
