import type { StructureName } from "../../../domain/build/placer/structureName";

export interface AnnouncedStructures {
  /** Returns false when a new name did not fit the memory limit. */
  add(names: readonly StructureName[]): boolean;
  names(): readonly StructureName[];
  droppedAny(): boolean;
}
