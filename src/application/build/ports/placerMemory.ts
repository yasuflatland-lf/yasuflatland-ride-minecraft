import type { Placement } from "../../../domain/build/placer/memory";
import type { StructureHandle } from "../../../domain/build/structure/handle";

/** All operations remain available when persistence fails. */
export interface PlacerMemory {
  typedNames(): StructureHandle[];
  noteTyped(name: StructureHandle): void;
  placementOf(name: StructureHandle): Placement;
  remember(name: StructureHandle, placement: Placement): void;
}
