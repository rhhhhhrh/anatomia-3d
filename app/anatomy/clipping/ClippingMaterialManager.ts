import * as THREE from "three";

interface OriginalClippingState { clippingPlanes: THREE.Plane[] | null; clipIntersection: boolean; clipShadows: boolean; }

export class ClippingMaterialManager {
  private originals = new WeakMap<THREE.Material, OriginalClippingState>();
  private tracked = new Set<THREE.Material>();

  apply(objects: readonly THREE.Object3D[], input: THREE.Plane | readonly THREE.Plane[] | null): { materials: number; meshes: number } {
    const planes=input?(Array.isArray(input)?[...input]:[input as THREE.Plane]):[];
    const seen = new Set<THREE.Material>(); let meshes = 0;
    for (const root of objects) root.traverse((object) => {
      const renderable = object as THREE.Mesh | THREE.Points | THREE.Line;
      if (!(renderable as THREE.Mesh).isMesh && !(renderable as THREE.Points).isPoints && !(renderable as THREE.Line).isLine) return;
      meshes++;
      const materials = Array.isArray(renderable.material) ? renderable.material : [renderable.material];
      for (const material of materials) {
        if (!material || seen.has(material)) continue;
        seen.add(material); this.track(material);
        const original = this.originals.get(material)!;
        material.clippingPlanes = planes.length ? [...(original.clippingPlanes ?? []), ...planes] : original.clippingPlanes;
        material.clipIntersection = original.clipIntersection;
        material.clipShadows = planes.length ? true : original.clipShadows;
        material.needsUpdate = true;
      }
    });
    for (const material of [...this.tracked]) if (!seen.has(material)) this.releaseMaterial(material);
    return { materials: seen.size, meshes };
  }

  clear(): void { for (const material of [...this.tracked]) this.releaseMaterial(material); }
  get materialCount(): number { return this.tracked.size; }
  private track(material: THREE.Material): void { if (this.originals.has(material)) return; this.originals.set(material, { clippingPlanes: material.clippingPlanes ? [...material.clippingPlanes] : null, clipIntersection: material.clipIntersection, clipShadows: material.clipShadows }); this.tracked.add(material); }
  private releaseMaterial(material: THREE.Material): void { const original = this.originals.get(material); if (original) { material.clippingPlanes = original.clippingPlanes; material.clipIntersection = original.clipIntersection; material.clipShadows = original.clipShadows; material.needsUpdate = true; } this.tracked.delete(material); this.originals.delete(material); }
}
