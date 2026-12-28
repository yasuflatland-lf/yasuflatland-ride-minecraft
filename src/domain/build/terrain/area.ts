// The footprint and heights a terrain operation reads from two points (ADR 0233).
import { cellOf } from "../../shared/cells";
import { type CellBox, cellBox, sizeOf } from "../box";
import { type Taps, tapsForBox } from "../flow/taps";
import type { HeightRange } from "../heightRange";
import { BUILD_SPEC } from "../spec";

export type TerrainOp = "removeAbove" | "fillBelow";

/**
 * The footprint follows the selected box, which Rotate can turn, while the
 * heights stay those of the two tapped points whatever the live height or
 * later confirms did to the box.
 */
export function terrainArea(box: CellBox, taps: Taps): CellBox {
  const { from, to } = tapsForBox(box, taps);
  return cellBox(from, to);
}

export function terrainSides(area: CellBox): { x: number; z: number } {
  const { x, z } = sizeOf(area);
  return { x, z };
}

export function fillMarkCount(area: CellBox, bottomY: number): number {
  const { x, z } = terrainSides(area);
  return x * z * Math.max(0, area.max.y - bottomY + 1);
}

export function fitsTerrainLimit(
  op: TerrainOp,
  area: CellBox,
  range: HeightRange,
): boolean {
  return (
    op === "removeAbove" ||
    fillMarkCount(area, range.minY) <= BUILD_SPEC.maxFillMarks
  );
}

export function terrainEditBox(
  op: TerrainOp,
  area: CellBox,
  range: HeightRange,
): CellBox | undefined {
  if (op === "fillBelow") {
    return cellBox(cellOf({ ...area.min, y: range.minY }), area.max);
  }
  // The lower layer stays as the floor, so a floor at the world top leaves nothing to remove.
  if (area.min.y >= range.maxY) return undefined;
  return cellBox(
    cellOf({ ...area.min, y: area.min.y + 1 }),
    cellOf({ ...area.max, y: range.maxY }),
  );
}
