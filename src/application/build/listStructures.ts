import { pickerRows } from "../../domain/build/placer/pickerRows";
import type { StructureInfo } from "../../domain/build/structure/info";
import type { PlacerMemory } from "./ports/placerMemory";
import type { StructureCatalog } from "./ports/structureCatalog";

export class ListStructures {
  constructor(
    private readonly catalog: StructureCatalog,
    private readonly memory: Pick<PlacerMemory, "typedNames">,
  ) {}
  execute(): StructureInfo[] {
    return pickerRows({
      engine: this.catalog.list(),
      typed: this.memory.typedNames(),
      resolve: (name) => this.catalog.find(name),
    });
  }
}
