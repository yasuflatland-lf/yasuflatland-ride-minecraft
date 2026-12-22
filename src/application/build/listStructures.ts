import { BUILD_SPEC } from "../../domain/build/spec";
import type { StructureCatalog, StructureInfo } from "./ports/structureCatalog";

export class ListStructures {
  constructor(private readonly catalog: Pick<StructureCatalog, "list">) {}
  execute(): StructureInfo[] {
    return this.catalog.list().slice(0, BUILD_SPEC.placerListLimit);
  }
}
