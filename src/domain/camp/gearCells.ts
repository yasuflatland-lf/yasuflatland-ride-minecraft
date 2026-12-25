import { type Cell, cellOf } from "../shared/cells";
import type { Vec3 } from "../shared/vec";
import { groundRoofTentCells } from "./roofTent/placement";
import { tableCells, tableOrigin } from "./table";

export type GroundGearKind =
  "chair" | "table" | "fire_pit" | "dutch_oven" | "gas_lantern" | "roof_tent";

export function campGearCells({
  kind,
  location,
  yaw,
}: {
  kind: GroundGearKind;
  location: Vec3;
  yaw: number;
}): Cell[] {
  const floor = cellOf(location);
  if (kind === "roof_tent") {
    const { clear } = groundRoofTentCells(cellOf({ ...floor, y: floor.y - 1 }));
    return clear.filter((cell) => cell.y === floor.y);
  }
  if (kind === "table") {
    const offset = tableOrigin(cellOf({ x: 0, y: 0, z: 0 }), yaw);
    const first = cellOf({
      x: Math.round(location.x - offset.x),
      y: floor.y,
      z: Math.round(location.z - offset.z),
    });
    return tableCells(first, yaw);
  }
  return [floor];
}
