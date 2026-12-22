import type { Size } from "../../../domain/build/box";
import type { StructureHandle } from "../../../domain/build/structure/handle";

export type StructureInfo = Readonly<{ name: StructureHandle; size: Size }>;
export interface StructureCatalog {
  /** Missing names and engine errors both yield undefined. */
  find(name: string): StructureInfo | undefined;
}
