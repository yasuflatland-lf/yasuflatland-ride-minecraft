import { rowHoldingFeet } from "../../shared/footRow";
import type { Ticks } from "../../shared/ticks";
import type { Vec3 } from "../../shared/vec";
import { MOTION } from "./constants";
import type { Medium } from "./motion";

interface SubmergePolicy {
  readonly water: Medium;
  readonly stepProbeDrop: number;
  readonly kind: "submerge";
}

interface SurfacePolicy {
  readonly kind: "surface";
  readonly wetTakeoffLimit: Ticks;
}

/** Whether a transforming kind may dive or must stay on the surface (ADR 0050). */
export type WaterPolicy = SubmergePolicy | SurfacePolicy;

export function submergePolicy({
  water,
  stepProbeDrop,
}: Omit<SubmergePolicy, "kind">): SubmergePolicy {
  return Object.freeze({
    kind: "submerge",
    water: Object.freeze(water),
    stepProbeDrop,
  });
}

export function surfacePolicy(wetTakeoffLimit: Ticks): SurfacePolicy {
  if (!Number.isInteger(wetTakeoffLimit) || wetTakeoffLimit <= 0)
    throw new RangeError("Wet takeoff limit must be a positive integer");
  return Object.freeze({ kind: "surface", wetTakeoffLimit });
}

export function floatsOnSurface(policy: WaterPolicy): policy is SurfacePolicy {
  return policy.kind === "surface";
}

/** Every probe takes an offset from the feet. */
interface WaterProbes {
  readonly waterAt: (offset: Vec3) => boolean;
  readonly solidAt: (offset: Vec3) => boolean;
  readonly flowStepAt?: (offset: Vec3) => number | undefined;
}

/**
 * Blocks of water above the feet, counting contiguous full cells upward from
 * the cell that holds the feet, capped at maxHeight + 1 (ADR 0040).
 * Query cell centers to avoid rounding into the cell below.
 */
export function waterDepthAt(
  location: Vec3,
  probes: WaterProbes,
  maxHeight: number,
): number {
  const feetY = location.y;
  const center = (cellY: number) => ({ x: 0, y: cellY + 0.5 - feetY, z: 0 });
  let bottom = rowHoldingFeet(feetY, MOTION.waterFeetSlack);
  let cells = 0;
  const feet = center(bottom);
  const wetFeet = probes.waterAt(feet);
  if (wetFeet) cells = 1;
  // Feet resting on a partial block that cannot be waterlogged (mud and soul
  // sand top out at 0.875, dirt path and farmland at 0.9375) sit inside that
  // block's cell, so the water starts in the cell above it.
  else if (feetY > bottom) bottom += 1;
  else return 0;
  const maxCells = Math.ceil(maxHeight) + 1;
  while (cells < maxCells && probes.waterAt(center(bottom + cells))) cells++;
  if (cells === 0) return 0;
  // Water above a dry, non-solid feet cell is only overhead.
  if (!wetFeet && !probes.solidAt(feet)) return 0;
  // Thin flow over a floor is ground (ADR 0040).
  if (wetFeet && cells === 1) {
    const step = probes.flowStepAt?.(feet);
    if (
      step !== undefined &&
      step >= MOTION.thinFlowFromStep &&
      probes.solidAt(center(bottom - 1))
    )
      return 0;
  }
  return Math.min(bottom + cells - feetY, maxHeight + 1);
}

/** Whether the cell 0.3 blocks below the feet holds water (ADR 0051). */
export function waterBelowAt(waterAt: (offset: Vec3) => boolean): boolean {
  return waterAt({ x: 0, y: -0.3, z: 0 });
}
