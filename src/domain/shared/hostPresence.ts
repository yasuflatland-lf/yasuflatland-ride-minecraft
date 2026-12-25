import type { DimensionId } from "./ids";
import type { RoofMount } from "./roofMount";
import type { Vec3 } from "./vec";

export type HostPresence = "present" | "unknown" | "removed";

export type PresentHost = Readonly<{
  status: "present";
  dimensionId: DimensionId;
  location: Vec3;
  yaw: number;
  mount: RoofMount | undefined;
  moving: boolean;
}>;
