import type { AnatomySystemId, ModelManifestEntry } from "../types";

const base = {
  quality: "medium" as const, assetLevel: "candidate" as const, required: false,
  enabled: true, placeholder: false, source: "BodyParts3D Release 4.0", license: "CC BY 4.0",
  attribution: "BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International.",
  sourceVersion: "Release 4.0, 99% polygon reduction", unitScale: 0.001, reviewStatus: "technical-candidate",
};
const stems: Record<AnatomySystemId,string> = {skin:"skin",superficialMuscles:"superficial_muscles",deepMuscles:"deep_muscles",skeleton:"skeleton",organs:"organs",heart:"heart",arteries:"arteries",veins:"veins",respiratory:"respiratory",digestive:"digestive",nervous:"nervous",urinary:"urinary",lymphatic:"lymphatic"};
const counts: Record<AnatomySystemId,number> = {skin:1,superficialMuscles:8,deepMuscles:14,skeleton:118,organs:17,heart:17,arteries:264,veins:87,respiratory:5,digestive:23,nervous:15,urinary:6,lymphatic:2};
const layers: Record<AnatomySystemId,1|2|3|4|5|6> = {skin:1,superficialMuscles:2,deepMuscles:3,skeleton:4,organs:5,heart:6,arteries:6,veins:6,respiratory:6,digestive:6,nervous:6,urinary:6,lymphatic:6};
function candidate(systemId: AnatomySystemId, preload=false): ModelManifestEntry {
  const stem=stems[systemId];
  return {...base,id:systemId,systemId,layer:layers[systemId],preload,
    path:`/assets/models/anatomy/candidates/bodyparts3d/bodyparts3d_${stem}_candidate.glb`,
    fallbackPlaceholderPath:`/assets/models/anatomy/placeholders/${stem}_placeholder.glb`,
    mappingFile:`/assets/models/anatomy/candidates/bodyparts3d/${systemId}-node-mapping.json`,
    expectedStructureCount:counts[systemId],importTransform:"Shared BodyParts3D coordinates; mm-to-m 0.001; no centering",
    fallbackReason:"Candidate missing, failed to parse, or failed to register."};
}
/** Technical candidates only; successful loading is not medical review. */
export const modelManifest: readonly ModelManifestEntry[] = [
  candidate("skin",true),candidate("superficialMuscles",true),candidate("deepMuscles"),candidate("skeleton",true),
  candidate("organs"),candidate("heart"),candidate("arteries"),candidate("veins"),candidate("respiratory"),
  candidate("digestive"),candidate("nervous"),candidate("urinary"),candidate("lymphatic"),
] as const;
export const modelBySystem=new Map(modelManifest.map(entry=>[entry.systemId,entry]));

const frogBase = {
  quality: "medium" as const, assetLevel: "candidate" as const, required: true, enabled: true,
  placeholder: false, preload: true, source: "NIH 3D Frog Dissection Kit 3DPX-000268",
  license: "CC BY", attribution: "Frog Dissection Kit by Meghan McCarthy, shared by NIH 3D under CC BY.",
  sourceVersion: "NIH 3D version 2", unitScale: 0.001, reviewStatus: "technical-partial-candidate",
  importTransform: "Shared NIH source coordinates preserved; millimetres to metres applied once at common model roots.",
};
export const frogModelManifest: readonly ModelManifestEntry[] = [
  {...frogBase,id:"frog-body",systemId:"skin",layer:1,path:"/assets/models/anatomy/candidates/frog/frog_body_candidate.glb",expectedStructureCount:1},
  {...frogBase,id:"frog-organs",systemId:"organs",layer:5,path:"/assets/models/anatomy/candidates/frog/frog_organs_candidate.glb",expectedStructureCount:1},
] as const;

/** NIH 3D skeleton-only partial candidate; kept as one structure because the source has no authoritative per-bone map. */
export const ratModelManifest: readonly ModelManifestEntry[] = [{
  id:"rat-skeleton",systemId:"skeleton",layer:4,quality:"medium",assetLevel:"candidate",required:true,
  enabled:true,placeholder:false,preload:true,path:"/assets/models/anatomy/candidates/rat/rat_skeleton_candidate.glb",
  source:"NIH 3D Rat Skeleton 3DPX-000361",license:"CC BY",
  attribution:"Rat Skeleton by rednasnai, shared through NIH 3D under CC BY.",sourceVersion:"NIH 3D version 2",
  unitScale:0.001,reviewStatus:"technical-partial-candidate",expectedStructureCount:1,
  importTransform:"NIH source coordinates preserved; millimetres to metres applied once at the common model root.",
}] as const;
