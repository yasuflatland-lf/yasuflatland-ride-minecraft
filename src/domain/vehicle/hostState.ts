import type { PresentVehicleHost } from "../shared/hostPresence";
import type { DimensionId } from "../shared/ids";
import { length, type Vec3 } from "../shared/vec";
import type { VehicleProfile } from "./profile";
import { SPEC } from "./spec";

interface HostSnapshot {
  readonly velocity: Vec3;
  readonly location: Vec3;
  readonly yaw: number;
}

export function hostStateFrom(
  { velocity, location, yaw }: HostSnapshot,
  profile: VehicleProfile,
  dimensionId: DimensionId,
): PresentVehicleHost {
  return {
    status: "present",
    dimensionId,
    location,
    yaw,
    mount: profile.roofTent,
    moving: length(velocity) > SPEC.hostMovingSpeed,
  };
}
