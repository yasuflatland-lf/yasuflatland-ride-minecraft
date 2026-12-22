import type { Size } from "../../../domain/build/box";
import type { StructureHandle } from "../../../domain/build/structure/handle";

export type StructureInfo = Readonly<{ name: StructureHandle; size: Size }>;
export interface StructureCatalog {
  /** Sorted by name, excluding our namespaces. Engine errors omit unavailable entries. */
  list(): StructureInfo[];
  /** Missing names and engine errors both yield undefined. */
  find(name: string): StructureInfo | undefined;
}
