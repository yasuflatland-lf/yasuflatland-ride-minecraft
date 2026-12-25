import type { DimensionId } from "./ids";
import { distance3, type Vec3 } from "./vec";

export const SEAT_RETURN_REACH = 6;

export interface SeatPlace {
  readonly dimension: DimensionId;
  readonly at: Vec3;
}

export function staysNearGear(
  gear: SeatPlace,
  rider: SeatPlace | undefined,
  reach = SEAT_RETURN_REACH,
): boolean {
  return (
    rider !== undefined &&
    gear.dimension === rider.dimension &&
    distance3(gear.at, rider.at) <= reach
  );
}
