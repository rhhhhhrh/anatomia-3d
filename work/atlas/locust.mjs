// Original teaching illustration. The standing adult, spread wings and
// opened systems are distinct study views, with a shared scale and landmarks.
import {locustFacts,locustSections} from "../../app/atlas/locust.ts";
import {assembly} from "./locustGeometry.mjs";
import {exterior} from "./locustBody.mjs";
import {organs} from "./locustSystems.mjs";
import {spread,tegmina} from "./locustWing.mjs";

export const locustCredit="ANATOMIA original 3D teaching illustration of a winged adult locust (Acrididae). Simplified colours, proportions, wing venation and internal anatomy. Separate lateral and spread-wing study poses.";
export const locustPosterGroups=Object.fromEntries(locustSections.map(s=>[s.id,s.match]));

export function locust(){
  const {add,finish}=assembly();
  exterior(add);
  tegmina(add);
  spread(add);
  organs(add);
  const parts=finish();
  for(const p of parts){
    if(!locustFacts[p.id]||!locustPosterGroups[p.system]?.(p))throw Error("Missing locust structure mapping: "+p.id);
  }
  return parts;
}
