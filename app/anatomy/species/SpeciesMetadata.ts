import type { SpeciesId } from "./SpeciesManifest";
export interface SpeciesStructureMetadata { speciesId:SpeciesId; structureId:string; representationId:string; sourceStructureId:string; scientificName?:string; sourceDatabase:string; reviewStatus:"needs-review"|"reviewed"; }
