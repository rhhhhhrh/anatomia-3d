import { speciesManifest, type SpeciesDefinition, type SpeciesId } from "./SpeciesManifest";

/** Read-only registry shared by UI and future species model loaders. */
export class SpeciesRegistry {
  private readonly entries = new Map(speciesManifest.map((species) => [species.id, species]));
  all(): SpeciesDefinition[] { return [...this.entries.values()]; }
  get(id: SpeciesId): SpeciesDefinition { const species=this.entries.get(id);if(!species)throw new Error(`Unknown species: ${id}`);return species; }
  canLoad(id: SpeciesId): boolean { return this.get(id).availability === "integrated"; }
}
export const speciesRegistry = new SpeciesRegistry();
