import type { Cell } from "../../../domain/shared/cells";
import type { DimensionId } from "../../../domain/shared/ids";

export interface GearOccupancy {
  isOccupied(dimension: DimensionId, cells: readonly Cell[]): boolean;
}
