import type { Cell } from "./cells";
import { type Footprint, footprintColumns } from "./footprint";
import type { Vec3 } from "./vec";

/** Rain is drawn per block column, and entities never occlude it (ADR 0207). */
export function rainCeilingCells(
  origin: Vec3,
  yawDeg: number,
  shape: Footprint,
  roofHeight: number,
): Cell[] {
  return footprintColumns(
    origin,
    yawDeg,
    shape,
    Math.floor(origin.y + roofHeight) + 1,
  );
}
