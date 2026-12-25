import type { Vec2 } from "./vec";

export type RoofShell = "raised" | "flat";

export type RoofMount = Readonly<{
  /** Blocks from the vehicle origin to the roof surface. */
  roofHeight: number;
  /** Center of the mounted gear on the roof, vehicle-local (x = left, z = forward). */
  anchor: Vec2;
  shell: RoofShell;
  /** Whether the mounted gear supplies its own entrance ladder. */
  ladder: boolean;
  /** Vehicle-local foot point of the entrance. */
  entrance: Vec2;
}>;
