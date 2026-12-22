import { BUILD_SPEC } from "../../domain/build/spec";
import type { PlacerMemory } from "./ports/placerMemory";
import type { StructureCatalog, StructureInfo } from "./ports/structureCatalog";

export class ListStructures {
  constructor(
    private readonly catalog: StructureCatalog,
    private readonly memory: Pick<PlacerMemory, "typedNames">,
  ) {}
  execute(): StructureInfo[] {
    const entries = this.catalog.list().slice(0, BUILD_SPEC.placerListLimit);
    if (entries.length === BUILD_SPEC.placerListLimit) return entries;
    const seen = new Set(entries.map((e) => e.name));
    for (const name of this.memory.typedNames()) {
      if (seen.has(name)) continue;
      const info = this.catalog.find(name);
      if (!info || seen.has(info.name)) continue;
      entries.push(info);
      seen.add(info.name);
      if (entries.length === BUILD_SPEC.placerListLimit) break;
    }
    return entries;
  }
}
