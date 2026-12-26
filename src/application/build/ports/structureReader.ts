import type { StructureCells } from "../../../domain/build/placer/scan";
import type { StructureHandle } from "../../../domain/build/structure/handle";

export interface StructureReader {
  /** Returns undefined for missing or unreadable structures. Never throws. */
  open(handle: StructureHandle): StructureCells | undefined;
}
