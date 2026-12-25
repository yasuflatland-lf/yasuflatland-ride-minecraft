import { type Cell, cellOf } from "../shared/cells";
import { snapYaw } from "../shared/facing";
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
    // A raw entity rotation uses the x axis only at exact half turns.
    const axisYaw = snapYaw(yaw % 180 === 0 ? 0 : 90);
    const offset = tableOrigin(cellOf({ x: 0, y: 0, z: 0 }), axisYaw);
    const first = cellOf({
      x: Math.round(location.x - offset.x),
      y: floor.y,
      z: Math.round(location.z - offset.z),
    });
    return tableCells(first, axisYaw);
  }
  return [floor];
}
