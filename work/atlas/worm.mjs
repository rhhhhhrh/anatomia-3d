// All geometry is original. References and teaching limits are in wormSources
// and wormFacts. Anterior is -X, dorsal +Y, with the lateral view from +Z.
// The transverse plate is independently magnified and turned to face +Z.
import {wormSections,wormFacts} from "../../app/atlas/worm.ts";
import {assembly} from "./wormGeometry.mjs";
import {external} from "./wormBody.mjs";
import {anterior} from "./wormInside.mjs";
import {transverse} from "./wormCross.mjs";

export const wormCredit="ANATOMIA original 3D teaching illustration of an adult earthworm (Lumbricus terrestris). One example of segment count, independently enlarged anterior and transverse views, simplified tissue colours and organ positions.";
export const wormPosterGroups=Object.fromEntries(wormSections.map(s=>[s.id,s.match]));
export function worm(){
  const {add,finish}=assembly();
  external(add);anterior(add);transverse(add);
  const parts=finish();
  for(const p of parts){
    if(!wormFacts[p.id]||!wormPosterGroups[p.system]?.(p))throw Error("Missing earthworm entry: "+p.id);
  }
  return parts;
}
