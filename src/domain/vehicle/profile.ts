import type { PaintPolicy } from "../shared/paint";
import type { RoofTentMount } from "../shared/roofTent";
import type { Vec2 } from "../shared/vec";
import type { EquipmentRule } from "./equipment/equipment";
import type { HintZones } from "./hints";
import type { VehicleKind } from "./kind";
import type { PlacementGift } from "./placement/gift";
import type { PlacementRule } from "./placement/placement";
import type { RiderPoseTable } from "./riderPose";
import type { RiderProtection } from "./riderProtection";
import type { StandInRule } from "./standIn";

/** Front and half width from the center, height from the feet to the collision box top, in blocks. */
export interface VehicleBody {
  readonly front: number;
  /** Blocks from the center to the farthest point behind it that the ram box reaches when reversing (ADR 0006). */
  readonly rear: number;
  readonly halfWidth: number;
  readonly height: number;
}

export interface SeatLayout {
  /** x = left, z = forward; index 0 is the driver. */
  readonly positions: readonly Vec2[];
}

/**
 * How a boarding player gets a seat. "engine" leaves it to minecraft:rideable, which
 * seats riders by their place in its rider list (ADR 0019), so the lowest free seat
 * fills first. "chosen" seats them in the free seat they aim at, each seat a ball of
 * `aimRadius` blocks at `aimHeight` above the vehicle's feet, and keeps every rider in
 * their seat while others get in and out (ADR 0120).
 */
type SeatBoarding =
  | { readonly order: "engine" }
  | {
      readonly order: "chosen";
      readonly aimHeight: number;
      readonly aimRadius: number;
    };

export interface BeamPattern {
  /** Light level (0 to 15) of the light block at each reach, by index. Absent = 15 for every reach (ADR 0020). */
  readonly levels?: readonly number[];
  /** Blocks ahead of the center. */
  readonly reach: readonly number[];
  /** Sideways offsets in blocks. */
  readonly lanes: readonly number[];
}

/**
 * The view riders get off the road (ADR 0028, 0071): `near` is the vanilla view from
 * behind, as F5 shows it, `mid` pulls back enough to frame the scaled SUV (ADR 0170),
 * and `far` pulls back far enough to show a long body whole.
 */
export type ChaseCamera = "near" | "mid" | "far";

export interface VehicleProfile {
  readonly kind: VehicleKind;
  /** Most vehicles of this kind one player keeps; one more removes their oldest (ADR 0066). */
  readonly fleetLimit: number;
  readonly body: VehicleBody;
  /** A rain ceiling over the body while resting and occupied; absent for kinds without one (ADR 0270). */
  readonly rainShelter?: { readonly roofHeight: number };
  /** The widest ram half width any step of this kind may report; absent = body.halfWidth. The ram query radius covers it (ADR 0180). */
  readonly maxRamHalfWidth?: number;
  /**
   * Reversing faster than this (blocks/tick) rams. Set per kind below its full
   * reverse speed; moving forward always uses SPEC.ramMinSpeed (ADR 0006).
   */
  readonly ramMinReverseSpeed: number;
  readonly repelsHostiles: boolean;
  /**
   * The farthest any part of the body, or a stand-in box, reaches from the center
   * across the ground, in blocks: a circle the vehicle covers at any heading. Things
   * placed beside vehicles keep out of it (ADR 0122).
   */
  readonly footprint: number;
  /** Refreshed every tick on each seated rider and deck-seat player of this kind (ADR 0150). */
  readonly riderProtections: readonly RiderProtection[];
  /** Per-seat grip and stepped lean poses; absent for kinds without them (ADR 0250). */
  readonly riderPose?: RiderPoseTable;
  readonly seats: SeatLayout;
  /** How a boarding player gets a seat, set per kind (ADR 0050). */
  readonly boarding: SeatBoarding;
  /**
   * Where a rider who leaves seat i is put, x = left and z = forward from the vehicle's
   * center, at its feet height, in place of the engine's dismount spot. Absent, or
   * undefined at a seat, keeps the engine's spot (ADR 0141).
   */
  readonly seatExits?: readonly (Vec2 | undefined)[];
  /**
   * Seats that exist only while the vehicle is parked, as deck seats after the deck
   * seats of its own seats (x = left, z = forward). Absent = none (ADR 0095).
   */
  readonly heldSeats?: SeatLayout;
  /** A rider in the wheel deck seat operates the headlights while parked (ADR 0149). */
  readonly deckSeatDriverHeadlights?: boolean;
  readonly beams: BeamPattern;
  readonly placement: PlacementRule;
  readonly chaseCamera: ChaseCamera;
  /** Whether dyes are accepted and which paint this kind shows (ADR 0076). */
  readonly paintPolicy: PaintPolicy;
  /**
   * Where players on foot get hints (ADR 0086). Absent = the kind shows no hints: the
   * SUV and the boat take hits on their whole body.
   */
  readonly hints?: HintZones;
  /**
   * A stand-in entity that takes the vehicle's hits and interactions at a spot its own
   * hitboxes cannot follow as it turns (ADR 0116). Absent = none: the SUV and the boat take
   * hits on their own boxes.
   */
  readonly standIn?: StandInRule;
  /** The gift a player gets the first time they place this kind (ADR 0093). Absent = no gift. */
  readonly placementGift?: PlacementGift;
  /** Available switches, in cab monitor screen order (ADR 0139). */
  readonly equipment?: EquipmentRule;
  /** Roof tent mount (see the roof tent ADR, issue #1079). Absent = no mount: sportsboat and bulldozer have none. */
  readonly roofTent?: RoofTentMount;
}

/** The ram half width the core never exceeds for this profile (ADR 0180). */
export function ramHalfWidthLimit(profile: VehicleProfile): number {
  return Math.max(
    profile.body.halfWidth,
    profile.maxRamHalfWidth ?? profile.body.halfWidth,
  );
}

/** The body box that ramming and repelling measure targets against. */
export type ContactBody = Pick<VehicleBody, "front" | "rear" | "halfWidth">;

/** The profile's body with the drive-reported half width, capped at the ram limit (ADR 0180). */
export function contactBody(
  profile: VehicleProfile,
  reportedWidth: number | undefined,
): ContactBody {
  const { front, rear, halfWidth } = profile.body;
  return {
    front,
    rear,
    halfWidth: Math.min(reportedWidth ?? halfWidth, ramHalfWidthLimit(profile)),
  };
}
