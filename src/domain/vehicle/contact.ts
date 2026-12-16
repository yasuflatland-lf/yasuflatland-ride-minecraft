import { dot, rightOf, type Vec2, type Vec3 } from "../shared/vec";
import { SPEC } from "./spec";

/** What a ram target is riding, as far as ram protection cares (ADR 0006). */
export type RamMount = "vehicle" | "deckSeat";

export interface NearbyEntity {
  readonly id: string;
  /** World-space offset from the vehicle's feet. */
  readonly offset: Vec3;
  readonly hostile?: boolean;
  /** Undefined when the target rides nothing, or something that is neither a vehicle nor a deck seat. */
  readonly mount?: RamMount;
}

export interface ContactHit {
  readonly id: string;
  readonly damage: number;
  readonly push: Vec2;
  readonly pushUp: number;
}

/** Signed distances along the vehicle's heading and to its right. */
export function bodyLocalOf(
  offset: Vec3,
  forward: Vec2,
): { ahead: number; side: number } {
  return { ahead: dot(offset, forward), side: dot(offset, rightOf(forward)) };
}

export function withinContactHeight(dy: number): boolean {
  return SPEC.ramMinDy <= dy && dy <= SPEC.ramMaxDy;
}
