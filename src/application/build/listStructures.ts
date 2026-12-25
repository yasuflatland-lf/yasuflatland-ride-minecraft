import {
  type PickerFirstStep,
  packRows,
  pickerFirstStep,
} from "../../domain/build/placer/pickerModel";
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
    private readonly announced: Pick<
      AnnouncedStructures,
      "names" | "droppedAny"
    >,
  ) {}

  firstStep(): PickerFirstStep & { readonly dropped: boolean } {
    const step = pickerFirstStep({
      engine: this.catalog.list(),
      announced: this.announced.names(),
      typed: this.memory.typedNames(),
      resolve: (name) => this.catalog.find(name),
    });
    return { ...step, dropped: this.announced.droppedAny() };
  }

  rowsOf(pack: string): StructureInfo[] {
    return packRows(
      {
        engine: this.catalog.list(),
        announced: this.announced.names(),
        typed: [],
        resolve: (name) => {
          if (!this.cache.has(name))
            this.cache.set(name, this.catalog.find(name));
          return this.cache.get(name);
        },
      },
      pack,
    );
  }
}
