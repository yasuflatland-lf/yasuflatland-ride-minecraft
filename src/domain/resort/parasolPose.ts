import { type Cell, cellCenter, cellKey, cellOf } from "../shared/cells";
import { type Facing4, snapYaw4 } from "../shared/facing";
import { regularOctagonFootprint } from "../shared/footprint";
import { LocalFrame } from "../shared/frame";
import { rainCeilingCells } from "../shared/rainCeiling";
import { forward, type Vec3 } from "../shared/vec";
import { PARASOL_SPEC } from "./spec";

/** A placed parasol's pose. Immutable. */
export interface ParasolPose {
  /** The base centre minus half a block in x/z; fractional with model offsets. */
  readonly base: Vec3;
  /** The canopy's centre at ground level. */
  readonly canopyCenter: Vec3;
  /** The entity's facing; the model's -z, the canopy side, points this way. */
  readonly yaw: Facing4;
}

/** The unit step of a quarter-turn yaw, as exact integers. */
function quarterStep(yaw: Facing4): { x: number; z: number } {
  const f = forward(yaw);
  return { x: Math.round(f.x), z: Math.round(f.z) };
}

/**
 * `pressed` is the block whose top face was used. The canopy centre is the middle of that
 * face. The base sits `baseOffset` blocks on, in the player's facing snapped to a quarter
 * turn, and the entity faces back toward the player so the canopy is on the player's side.
 */
export function parasolPose(pressed: Cell, playerYaw: number): ParasolPose {
  const yaw = snapYaw4(playerYaw + 180);
  const toCanopy = quarterStep(yaw);
  return {
    yaw,
    canopyCenter: cellCenter(pressed, 1),
    base: {
      x: pressed.x - toCanopy.x * PARASOL_SPEC.baseOffset,
      y: pressed.y + 1,
      z: pressed.z - toCanopy.z * PARASOL_SPEC.baseOffset,
    },
  };
}

/** Rebuilds the pose of a placed parasol from its base position and facing. */
export function parasolPoseAt(base: Vec3, yaw: number): ParasolPose {
  const facing = snapYaw4(yaw);
  const toCanopy = quarterStep(facing);
  return {
    yaw: facing,
    base,
    canopyCenter: {
      x: base.x + 0.5 + toCanopy.x * PARASOL_SPEC.baseOffset,
      y: base.y,
      z: base.z + 0.5 + toCanopy.z * PARASOL_SPEC.baseOffset,
    },
  };
}

/** The cells the base and pole occupy. All must be air and outside vehicle and camp space. */
export function parasolFootCells(pose: ParasolPose): Cell[] {
  const frame = LocalFrame.grid(pose.base, pose.yaw);
  const cells = new Map<string, Cell>();
  for (const c of PARASOL_SPEC.footCells) {
    const { x, y, z } = frame.toWorld(c);
    // Model cells assume a block-centred origin. A fractional translation can
    // overlap two world columns on an axis; both must pass the clearance rules.
    for (let ix = Math.floor(x); ix < Math.ceil(x + 1); ix++)
      for (let iz = Math.floor(z); iz < Math.ceil(z + 1); iz++) {
        const cell = { x: ix, y, z: iz };
        cells.set(cellKey(cellOf(cell)), cellOf(cell));
      }
  }
  return [...cells.values()];
}

export function parasolBaseCenter({ base }: ParasolPose): Vec3 {
  return { x: base.x + 0.5, y: base.y, z: base.z + 0.5 };
}

/** The cell below the base, whose top face must be solid. */
export function parasolSupportCell(pose: ParasolPose): Cell {
  const base = parasolBaseCenter(pose);
  return cellOf({ ...base, y: base.y - 1 });
}

/** The columns that get a rain ceiling, in the first cell above the canopy's top (ADR 0207). */
export function parasolCeilingCells(pose: ParasolPose): Cell[] {
  return rainCeilingCells(
    pose.canopyCenter,
    pose.yaw,
    regularOctagonFootprint(PARASOL_SPEC.canopyFlatHalfWidth),
    PARASOL_SPEC.canopyTop,
  );
}

/** True when `base` is closer than `minBaseDistance` (Chebyshev) to any of `others`. */
export function tooCloseToOtherBase(
  base: Vec3,
  others: readonly Vec3[],
): boolean {
  return others.some(
    (other) =>
      Math.max(
        Math.abs(base.x - other.x),
        Math.abs(base.y - other.y),
        Math.abs(base.z - other.z),
      ) < PARASOL_SPEC.minBaseDistance,
  );
}
