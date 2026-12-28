// Original educational geometry. References are in the student-facing
// birdSources list. No scan or third-party art is embedded in these meshes.
import {birdFacts,birdSections} from "../../app/atlas/bird.ts";
import {assembly} from "./birdGeometry.mjs";
import {exterior} from "./birdBody.mjs";
import {organs} from "./birdSystems.mjs";
import {spread} from "./birdWing.mjs";

export const birdCredit="ANATOMIA original 3D teaching illustration of a domestic pigeon (Columba livia). Separate folded and spread poses, simplified proportions, colours and internal anatomy.";
export const birdPosterGroups=Object.fromEntries(birdSections.map(s=>[s.id,s.match]));

export function bird(){
  const {add,finish}=assembly();
  exterior(add);
  organs(add);
  spread(add);
  const parts=finish();
  for(const p of parts){
    if(!birdFacts[p.id]||!birdPosterGroups[p.system]?.(p))throw Error("Missing pigeon structure mapping: "+p.id);
  }
  return parts;
}
