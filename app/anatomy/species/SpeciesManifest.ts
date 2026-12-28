import type { AnatomyLayer, AnatomySystemId, ModelAssetLevel } from "../types";
import type { SpeciesCapability } from "./SpeciesCapability";

export type SpeciesId = "human" | "dog" | "cat" | "pig" | "rabbit" | "rat" | "frog" | "chicken" | "fish";
export type SpeciesAvailability = "integrated" | "resource-preparing" | "blocked";
export type SpeciesCompleteness = "complete" | "partial" | "unavailable";

export interface SpeciesDefinition {
  id: SpeciesId;
  commonNameZh: string;
  commonNameEn: string;
  scientificName: string;
  availableSystems: AnatomySystemId[];
  dissectionOrder: AnatomyLayer[];
  assetLevel: ModelAssetLevel | "candidate-blocked";
  availability: SpeciesAvailability;
  supportsVirtualDissection: boolean;
  completeness: SpeciesCompleteness;
  unavailableSystems: AnatomySystemId[];
  capability: SpeciesCapability;
  sourceSummary: string;
}

const unavailable = (
  id: Exclude<SpeciesId, "human">,
  commonNameZh: string,
  commonNameEn: string,
  scientificName: string,
  availability: SpeciesAvailability = "resource-preparing",
): SpeciesDefinition => ({
  id,
  commonNameZh,
  commonNameEn,
  scientificName,
  availableSystems: [],
  dissectionOrder: [],
  assetLevel: "candidate-blocked",
  availability,
  supportsVirtualDissection: false,
  completeness: "unavailable",
  unavailableSystems: ["skin", "superficialMuscles", "deepMuscles", "skeleton", "organs", "heart", "arteries", "veins", "respiratory", "digestive", "nervous", "urinary", "lymphatic"],
  capability:createCapability([],false,false),
  sourceSummary: availability === "blocked" ? "资源受限：没有满足最低接入条件的统一解剖模型" : "尚未取得授权和结构均明确的可分层模型",
});

const allSystems:AnatomySystemId[]=["skin","superficialMuscles","deepMuscles","skeleton","organs","heart","arteries","veins","respiratory","digestive","nervous","urinary","lymphatic"];
function createCapability(systems:readonly AnatomySystemId[],peel:boolean,bloodFlow:boolean):SpeciesCapability{
  const enabled=new Set(systems);
  return {systems:{...Object.fromEntries(allSystems.map(id=>[id,enabled.has(id)])),body:enabled.has("skin"),circulatory:enabled.has("heart")||enabled.has("arteries")||enabled.has("veins")} as SpeciesCapability["systems"],tools:{selection:true,probe:true,peel,hide:true,isolate:true,opacity:true,standardClipping:true,freeClipping:true,undo:true,reset:true},animation:{bloodFlow}};
}

export const speciesManifest: readonly SpeciesDefinition[] = [
  {
    id: "human",
    commonNameZh: "人类",
    commonNameEn: "Human",
    scientificName: "Homo sapiens",
    availableSystems: ["skin", "superficialMuscles", "deepMuscles", "skeleton", "organs", "heart", "arteries", "veins", "respiratory", "digestive", "nervous", "urinary", "lymphatic"],
    dissectionOrder: [1, 2, 3, 4, 5, 6],
    assetLevel: "candidate",
    availability: "integrated",
    supportsVirtualDissection: true,
    completeness: "complete",
    unavailableSystems: [],
    capability:createCapability(allSystems,true,true),
    sourceSummary: "BodyParts3D Release 4.0 · CC BY 4.0",
  },
  unavailable("dog", "狗", "Dog", "Canis lupus familiaris"),
  unavailable("cat", "猫", "Cat", "Felis catus"),
  unavailable("pig", "猪", "Pig", "Sus scrofa domesticus"),
  unavailable("rabbit", "兔", "Rabbit", "Oryctolagus cuniculus"),
  {
    id:"rat",commonNameZh:"大鼠",commonNameEn:"Rat",scientificName:"Rattus norvegicus",
    availableSystems:["skeleton"],dissectionOrder:[4],assetLevel:"candidate",availability:"integrated",
    supportsVirtualDissection:true,completeness:"partial",
    unavailableSystems:["skin","superficialMuscles","deepMuscles","organs","heart","arteries","veins","respiratory","digestive","nervous","urinary","lymphatic"],
    capability:createCapability(["skeleton"],false,false),sourceSummary:"NIH 3D Rat Skeleton 3DPX-000361 · CC BY · 整体骨骼",
  },
  {
    id: "frog", commonNameZh: "青蛙", commonNameEn: "Frog", scientificName: "Anura",
    availableSystems: ["skin", "organs"], dissectionOrder: [1, 5], assetLevel: "candidate",
    availability: "integrated", supportsVirtualDissection: true, completeness: "partial",
    unavailableSystems: ["superficialMuscles", "deepMuscles", "skeleton", "heart", "arteries", "veins", "respiratory", "digestive", "nervous", "urinary", "lymphatic"],
    capability:createCapability(["skin","organs"],true,false),
    sourceSummary: "NIH 3D Frog Dissection Kit 3DPX-000268 · CC BY · 身体外壳与内脏组合体",
  },
  unavailable("chicken", "鸡", "Chicken", "Gallus gallus domesticus"),
  unavailable("fish", "鱼", "Fish", "Actinopterygii"),
] as const;
