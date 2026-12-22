import type { Placement } from "../../../domain/build/placer/memory";
import type { StructureHandle } from "../../../domain/build/structure/handle";

/** Both operations remain available when persistence fails. */
export interface PlacerMemory {
  placementOf(name: StructureHandle): Placement;
  remember(name: StructureHandle, placement: Placement): void;
}
