import type {Catalog} from "../catalog";
import type {Assembly,CarpRevision} from "./assemblyCatalog";

// A view on the existing inventory. No global catalogue or GLB entry is added.
export const otherPlate="fish-operculum-far",otherCanal="fish-lateral-far";
export function bilateralGroup(g:Assembly|undefined,revision:CarpRevision|undefined){
 return g?.id==="fish"&&revision===4?{...g,parts:[...g.parts,otherPlate,otherCanal]}:g;
}
export function benchName(db:Catalog,id:string){
 return id===otherPlate?"远侧鳃盖":id===otherCanal?"远侧侧线":db.byId.get(id)?.name??id;
}
export function benchEnglish(db:Catalog,id:string){
 return id===otherPlate?"Far operculum":id===otherCanal?"Far lateral line":db.byId.get(id)?.en;
}

// The lines stay separately selectable and detachable. Only an attached
// line shares its own skin's opening, stroke preview and margin motion.
export const flankPairs=[["fish-wall","fish-lateral"],["fish-body",otherCanal]] as const;
export function lineFor(skin?:string){
 return flankPairs.find(([id])=>id===skin)?.[1];
}
export function flankFor(line?:string){
 return flankPairs.find(([,id])=>id===line)?.[0];
}
export function innerFlank(part:string|undefined,layer:number,normalZ:number){
 // The removable wall faces +Z, the contralateral shell faces −Z.
 return (layer>.5)===(part==="fish-body"?normalZ<=0:normalZ>=0);
}
