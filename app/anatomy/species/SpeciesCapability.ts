import type { AnatomySystemId } from "../types";
import type { DissectionTool } from "../dissection/DissectionToolController";

export interface SpeciesCapability {
  systems: Record<AnatomySystemId, boolean> & {body:boolean;circulatory:boolean};
  tools: {
    selection:boolean; probe:boolean; peel:boolean; hide:boolean; isolate:boolean; opacity:boolean;
    standardClipping:boolean; freeClipping:boolean; undo:boolean; reset:boolean;
  };
  animation: { bloodFlow:boolean };
}

export type SpeciesToolCapability = keyof SpeciesCapability["tools"];
export const toolCapabilityMap:Readonly<Partial<Record<DissectionTool,SpeciesToolCapability>>>={
  select:"selection",probe:"probe",peel:"peel",hide:"hide",isolate:"isolate",opacity:"opacity",
  standardClip:"standardClipping",freeClip:"freeClipping",
};
export function enabledSystems(capability:SpeciesCapability):AnatomySystemId[]{return (["skin","superficialMuscles","deepMuscles","skeleton","organs","heart","arteries","veins","respiratory","digestive","nervous","urinary","lymphatic"] as AnatomySystemId[]).filter(id=>capability.systems[id]);}
export function supportsTool(capability:SpeciesCapability,tool:DissectionTool):boolean{const key=toolCapabilityMap[tool];return key?capability.tools[key]:false;}
export function enabledTools(capability:SpeciesCapability):DissectionTool[]{return (["select","probe","peel","hide","isolate","opacity","standardClip","freeClip"] as DissectionTool[]).filter(tool=>supportsTool(capability,tool));}
