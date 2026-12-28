import * as THREE from "three";

export function disposeObject(root: THREE.Object3D, disposed = new Set<object>()): void {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    if (!disposed.has(object.geometry)) { object.geometry.dispose(); disposed.add(object.geometry); }
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture && !disposed.has(value)) { value.dispose(); disposed.add(value); }
      if (!disposed.has(material)) { material.dispose(); disposed.add(material); }
    }
  });
}
