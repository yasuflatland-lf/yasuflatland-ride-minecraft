import type { GearOccupancy } from "../../../application/shared/ports/gearOccupancy";
import {
  type Cell,
  cellCenter,
  cellsOverlap,
} from "../../../domain/shared/cells";
import type { DimensionId } from "../../../domain/shared/ids";
import { distance3, type Vec3 } from "../../../domain/shared/vec";

export type GearCellSource = (
  dimension: DimensionId,
  near: Vec3,
  radius: number,
) => readonly Cell[];

export const GEAR_OCCUPANCY_RADIUS = 4;
const MAX_FLOOR_REACH = 2;

export class GearOccupancyRegistry implements GearOccupancy {
  private readonly sources: GearCellSource[] = [];

  register(source: GearCellSource): void {
    this.sources.push(source);
  }

  isOccupied(dimension: DimensionId, cells: readonly Cell[]): boolean {
    const centers: Vec3[] = [];
    try {
      for (const cell of cells) {
        const near = cellCenter(cell);
        // Reserve two blocks for the existing gear's origin. Opposite tent
        // corners and tall parasol poles can fall outside the first search.
        if (
          centers.some(
            (center) =>
              distance3(center, near) <=
              GEAR_OCCUPANCY_RADIUS - MAX_FLOOR_REACH,
          )
        )
          continue;
        centers.push(near);
        for (const source of this.sources)
          if (
            cellsOverlap(cells, source(dimension, near, GEAR_OCCUPANCY_RADIUS))
          )
            return true;
      }
      return false;
    } catch {
      // A chunk can unload between the clearance check and the entity query.
      return true;
    }
  }
}
