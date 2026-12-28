import type { RegisteredStructure } from "../../types";
import type { SpeciesId } from "../../species/SpeciesManifest";
import { structureKnowledge } from "../structures/catalog";
import type { StructureKnowledge } from "../types";

const normalize=(value:string)=>value.toLowerCase().replace(/^placeholder_/,"").replace(/[^a-z0-9]+/g,"_").replace(/^_|_$/g,"");
export class AnatomyKnowledgeGraph{
 private bySpecies=new Map<SpeciesId,StructureKnowledge[]>();
 constructor(entries:readonly StructureKnowledge[]=structureKnowledge){for(const entry of entries)this.bySpecies.set(entry.speciesId,[...(this.bySpecies.get(entry.speciesId)??[]),entry]);}
 all(speciesId:SpeciesId){return this.bySpecies.get(speciesId)??[];}
 get(speciesId:SpeciesId,id:string){const key=normalize(id);return this.all(speciesId).find(item=>item.id===key||item.aliases.some(alias=>key===normalize(alias)||key.endsWith(normalize(alias))))??null;}
 forStructure(speciesId:SpeciesId,structure:RegisteredStructure|null){if(!structure)return null;return this.get(speciesId,structure.id)??this.get(speciesId,structure.nodeName)??this.all(speciesId).find(item=>item.system===structure.system)??null;}
 relations(speciesId:SpeciesId,id:string){const item=this.get(speciesId,id);return item?item.relations.map(relation=>({...relation,structure:this.get(speciesId,relation.target)})):[];}
}
export const anatomyKnowledgeGraph=new AnatomyKnowledgeGraph();
