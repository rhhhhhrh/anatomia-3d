// Original procedural teaching model. Anatomical references (external form,
// arrangement of organs and carp-specific differences) are in fishSources.
import { fishFacts, fishSections } from "../../app/atlas/fish.ts";
import { assembly } from "./fishGeometry.mjs";
import { exterior } from "./fishBody.mjs";
import { axial, nerves, viscera, branchial } from "./fishSystems.mjs";

export const fishCredit = "ANATOMIA original 3D teaching illustration of a common carp (Cyprinus carpio). Simplified proportions, colours and tissue sections.";
export const fishPosterGroups = Object.fromEntries(fishSections.map(s=>[s.id,s.match]));

export function fish(){
  const {add,finish} = assembly();
  exterior(add);
  axial(add);
  nerves(add);
  viscera(add);
  branchial(add);
  const parts = finish();
  for(const p of parts){
    if(!fishFacts[p.id] || !fishPosterGroups[p.system]?.(p))throw Error("Missing fish structure mapping: "+p.id);
  }
  return parts;
}

