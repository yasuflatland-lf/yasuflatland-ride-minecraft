// Seat assignment and dismount detection (ADR 0019).
import type { Brand } from "../shared/ids";
import {
  distanceXZ,
  dot,
  forward,
  leftOf,
  localPoint,
  type Vec2,
  type Vec3,
} from "../shared/vec";
import type { HoldPose } from "./dock/floor";
import type { SeatLayout } from "./profile";

/** A layout index. The caller checks it against the kind's seat count. */
export type SeatIndex = Brand<number, "SeatIndex">;

/** Position in the engine rider list before filtering out non-players. */
export type EngineSlot = Brand<number, "EngineSlot">;

export function seatIndex(n: number): SeatIndex {
  if (!Number.isSafeInteger(n) || n < 0)
    throw new RangeError(
      `Seat index must be a non-negative safe integer, got ${n}`,
    );
  return n as SeatIndex;
}

export function engineSlot(n: number): EngineSlot {
  if (!Number.isSafeInteger(n) || n < 0)
    throw new RangeError(
      `Engine slot must be a non-negative safe integer, got ${n}`,
    );
  return n as EngineSlot;
}

export function seatOfSlot(
  slot: EngineSlot,
  seatCount: number,
): SeatIndex | undefined {
  return slot < seatCount ? seatIndex(slot) : undefined;
}

/** The driver's seat index in every kind's seat layout (ADR 0019). */
export const DRIVER_SEAT: SeatIndex = seatIndex(0);

/** Rideable height built into the shared deck seat entity (deck_seat.se.json). */
export const DECK_SEAT_HEIGHT = 0.52;

const HUNDREDTHS_PER_BLOCK = 100;

/** How far a deck seat is lifted so a rider sits as high as on the vehicle. Subtracts in hundredths of a block so parked seats keep exact decimal offsets. */
export function deckSeatRise(rideableHeight: number): number {
  return (
    (rideableHeight * HUNDREDTHS_PER_BLOCK -
      DECK_SEAT_HEIGHT * HUNDREDTHS_PER_BLOCK) /
    HUNDREDTHS_PER_BLOCK
  );
}

/** Half the smallest ground-plane distance between two seats: aim circles never overlap. */
export function halfSmallestSeatGap(
  positions: SeatLayout["positions"],
): number {
  if (positions.length < 2) return 0;
  let smallestGap = Number.POSITIVE_INFINITY;
  for (const [index, seat] of positions.entries()) {
    for (const other of positions.slice(index + 1)) {
      smallestGap = Math.min(smallestGap, distanceXZ(seat, other));
    }
  }
  return smallestGap / 2;
}

/**
 * Bounds the ground-plane distance from the vehicle to its seats, including deck
 * seats at the same x and z. `deckSeatRise` can lift deck seats above the vehicle,
 * so 3D searches add their own margin (see `ORPHAN_MARGIN` in `deckSeats.ts`).
 */
export function farthestSeatReach(layouts: readonly SeatLayout[]): number {
  return Math.max(
    0,
    ...layouts.flatMap(({ positions }) =>
      positions.map(({ x, z }) => Math.hypot(x, z)),
    ),
  );
}

/** Converts a world-space offset into seat coordinates for a vehicle facing `f`. */
export function toLocal(offset: Vec2, f: Vec2): Vec2 {
  return { x: dot(offset, leftOf(f)), z: dot(offset, f) };
}

export function nearestSeat(
  local: Vec2,
  positions: SeatLayout["positions"],
): SeatIndex {
  let best = DRIVER_SEAT;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const [i, seat] of positions.entries()) {
    const dist = distanceXZ(local, seat);
    if (dist < bestDist) {
      best = seatIndex(i);
      bestDist = dist;
    }
  }
  return best;
}

export function seatWorldPositions(
  pose: HoldPose,
  positions: SeatLayout["positions"],
): Vec3[] {
  const f = forward(pose.yaw);
  return positions.map((seat) => {
    // Seat x is positive to the left; localPoint takes right-positive offsets.
    const p = localPoint(pose, f, seat.z, -seat.x);
    return { x: p.x, y: pose.y, z: p.z };
  });
}
