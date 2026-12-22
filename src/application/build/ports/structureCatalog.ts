import type { StructureInfo } from "../../../domain/build/structure/info";

export interface StructureCatalog {
  /** Sorted by name, excluding our namespaces. Engine errors omit unavailable entries. */
  list(): StructureInfo[];
  /** Missing names and engine errors both yield undefined. */
  find(name: string): StructureInfo | undefined;
}
