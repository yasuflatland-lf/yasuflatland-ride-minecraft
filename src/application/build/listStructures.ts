import { pickerRows } from "../../domain/build/placer/pickerRows";
import type { StructureInfo } from "../../domain/build/structure/info";
import type { AnnouncedStructures } from "./ports/announcedStructures";
import type { PlacerMemory } from "./ports/placerMemory";
import type { StructureCatalog } from "./ports/structureCatalog";

export class ListStructures {
  // Missing announced names are slow to look up (ADR 0274 M6).
  private readonly cache = new Map<string, StructureInfo | undefined>();

  constructor(
    private readonly catalog: StructureCatalog,
    private readonly memory: Pick<PlacerMemory, "typedNames">,
    private readonly announced: Pick<AnnouncedStructures, "names">,
  ) {}

  execute(): StructureInfo[] {
    const announced = this.announced.names();
    const announcedNames = new Set<string>(announced);
    return pickerRows({
      engine: this.catalog.list(),
      announced,
      typed: this.memory.typedNames(),
      resolve: (name) => {
        if (!announcedNames.has(name)) return this.catalog.find(name);
        if (!this.cache.has(name))
          this.cache.set(name, this.catalog.find(name));
        return this.cache.get(name);
      },
    });
  }
}
