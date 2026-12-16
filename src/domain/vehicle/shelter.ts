import type { Cell } from "../shared/cells";
import { rectFootprint } from "../shared/footprint";
import { rainCeilingCells } from "../shared/rainCeiling";
import type { Vec3 } from "../shared/vec";
import type { VehicleBody } from "./profile";

export function shelterCells(
  location: Vec3,
  yaw: number,
  body: VehicleBody,
  roofHeight: number,
): Cell[] {
  return rainCeilingCells(
    location,
    yaw,
    rectFootprint(body.halfWidth, body.front),
    roofHeight,
  );
}
