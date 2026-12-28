import type { SpeciesId } from "./SpeciesManifest";
import { speciesRegistry } from "./SpeciesRegistry";
/** Guard used before delegating an integrated species to the shared AnatomyModelLoader. */
export function assertSpeciesLoadable(id:SpeciesId):void { if(!speciesRegistry.canLoad(id))throw new Error(`${speciesRegistry.get(id).commonNameZh}的可靠模型资源仍在准备中`); }
