import { type Cell, cellCenter, cellOf } from "../shared/cells";
import {
  bodyOpen,
  floorHolds,
  STAND_HAZARDS,
  type StandPolicy,
  type StandSample,
} from "../shared/standing";
import type { Vec3 } from "../shared/vec";
import { SPEC } from "./spec";

type SampleAt = (cell: Cell) => StandSample | undefined;

export const SEAT_EXIT_POLICY: StandPolicy = {
  body: "cover",
  floor: "ground",
  rejectDecorationFloor: false,
  hazards: STAND_HAZARDS,
};

export const OVERFLOW_EXIT_POLICY: StandPolicy = {
  ...SEAT_EXIT_POLICY,
  // The search also tries the row above a bush, which ground treats as support.
  hazards: new Set([...STAND_HAZARDS, "minecraft:sweet_berry_bush"]),
};

export function deckStandPolicy(
  alsoOpen: (typeId: string) => boolean,
): StandPolicy {
  return {
    body: "airOrLight",
    floor: "none",
    rejectDecorationFloor: false,
    hazards: new Set(),
    alsoOpen,
  };
}

function columns(at: Vec3): { x: number; z: number }[] {
  const { halfWidth } = SPEC.seatExit;
  const xs = new Set([
    Math.floor(at.x - halfWidth),
    Math.floor(at.x + halfWidth),
  ]);
  const zs = new Set([
    Math.floor(at.z - halfWidth),
    Math.floor(at.z + halfWidth),
  ]);
  return [...xs].flatMap((x) => [...zs].map((z) => ({ x, z })));
}

/**
 * Where a rider getting out at `at` (a seat exit at the vehicle's feet height) can
 * stand, or undefined to keep the engine's spot (ADR 0141). Every cell the player's
 * box overlaps in the feet and head rows must be air, a light block, ground cover a
 * player walks through or a low snow layer, and the cell under the middle of the feet
 * must be ground, not air, cover or a liquid. The policy excludes hazards from all
 * these cells. On ground lower than a full block, the rows above that ground are
 * checked and the player stands on its top.
 */
export function seatExitSpot(
  at: Vec3,
  sample: SampleAt,
  policy: StandPolicy = SEAT_EXIT_POLICY,
): Vec3 | undefined {
  const center = cellOf(at);
  const row = center.y;
  const canStand = (feet: number) =>
    floorHolds(sample({ ...center, y: feet - 1 }), policy) &&
    columns(at).every(({ x, z }) =>
      [feet, feet + 1].every((y) =>
        bodyOpen(sample(cellOf({ x, y, z })), policy),
      ),
    );

  if (canStand(row)) return at;
  if (at.y - row >= SPEC.seatExit.raisedFloor && canStand(row + 1))
    return { ...at, y: row + 1 };
  return undefined;
}

export function overflowExitSpot(
  feet: Cell,
  sample: SampleAt,
): Vec3 | undefined {
  return seatExitSpot(cellCenter(feet), sample, OVERFLOW_EXIT_POLICY);
}
