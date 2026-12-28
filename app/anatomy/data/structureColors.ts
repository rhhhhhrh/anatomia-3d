import * as THREE from "three";
import type { AnatomySystemId } from "../types";

const organPalette = ["#b9474f","#d17a4a","#d6a53d","#8f5c9d","#4e91a8","#73a65f","#c86484","#936d4b","#5c7fb7","#b66d9a","#668f79","#d08a68"];
const multicolorSystems = new Set<AnatomySystemId>(["organs","heart","respiratory","digestive","urinary","lymphatic"]);

export function teachingColorForStructure(structureId:string,systemId:AnatomySystemId):string|null {
  if(!multicolorSystems.has(systemId)) return null;
  let hash=2166136261;
  for(const character of structureId){hash^=character.charCodeAt(0);hash=Math.imul(hash,16777619);}
  return organPalette[(hash>>>0)%organPalette.length];
}

/** Clone per Mesh so highlighting or coloring one organ never recolors its neighbours. */
export function applyStructureTeachingColor(mesh:THREE.Mesh,structureId:string,systemId:AnatomySystemId):void {
  const color=teachingColorForStructure(structureId,systemId);
  if(!color) return;
  const materials=(Array.isArray(mesh.material)?mesh.material:[mesh.material]).map(material=>{
    const clone=material.clone();
    if("color" in clone&&(clone as THREE.MeshStandardMaterial).color instanceof THREE.Color)(clone as THREE.MeshStandardMaterial).color.set(color);
    return clone;
  });
  mesh.material=Array.isArray(mesh.material)?materials:materials[0];
}
