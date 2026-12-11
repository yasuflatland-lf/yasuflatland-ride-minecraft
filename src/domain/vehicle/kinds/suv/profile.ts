import { dyeable } from "../../../shared/paint";
import { motionLimitsOf, tyreLimitsOf } from "../../motion/limits";
import {
  clearanceHeight,
  type PlacementLiquid,
  type PlacementSurface,
} from "../../placement/placement";
import type { VehicleProfile } from "../../profile";
import { SUV_SEATS, seatPlaceOf } from "./seats";
import { SUV_SPEC } from "./spec";

const body = Object.freeze({
  front: SUV_SPEC.bodyFront,
  rear: SUV_SPEC.bodyFront,
  halfWidth: SUV_SPEC.bodyHalfWidth,
  height: SUV_SPEC.carHeight,
});

// Frozen because this one object is shared by every SUV; a write would change
// all of them at once and leave RAM_QUERY_RADIUS, computed at load, stale.
export const SUV_PROFILE: VehicleProfile = Object.freeze({
  kind: "suv",
  ridersFireProof: false,
  fleetLimit: 10, // Per player (ADR 0066).
  body,
  roofTent: Object.freeze({
    roofHeight: SUV_SPEC.roofTentRoofHeight,
    anchor: Object.freeze({
      x: SUV_SPEC.roofTentAnchorX,
      z: SUV_SPEC.roofTentAnchorZ,
    }),
    shell: SUV_SPEC.roofTentShell,
    ladder: SUV_SPEC.roofTentLadder,
    entrance: Object.freeze({
      x: SUV_SPEC.roofTentEntranceX,
      z: SUV_SPEC.roofTentEntranceZ,
    }),
  }),
  footprint: SUV_SPEC.footprint,
  ramMinReverseSpeed: SUV_SPEC.ramMinReverseSpeed,
  /**
   * Coordinates aligned with the vehicle's facing (x = left, z = forward).
   * 0 = driver's seat (front right), 1 = front passenger, 2 = behind the driver,
   * 3 = behind the front passenger. Values from ADR 0215; they must match
   * minecraft:rideable in packs/yasu_ride_bp/entities/yasu_ride/suv.se.json
   * and the seat_N bone pivots (pinned by tests/packs/suvSeats.test.ts).
   */
  seats: Object.freeze({
    positions: Object.freeze(
      SUV_SEATS.places.map((_, seat) => {
        const place = seatPlaceOf(SUV_SEATS, seat);
        if (!place) {
          throw new Error(`SUV seat ${seat} has no place in the layout`);
        }
        return place;
      }),
    ),
  }),
  boarding: Object.freeze({ order: "engine" }),
  beams: Object.freeze({
    reach: SUV_SPEC.headlightReach,
    lanes: Object.freeze([0]),
  }),
  // On the top face of a block only (ADR 0008).
  placement: Object.freeze({
    liquids: Object.freeze(new Set<PlacementLiquid>()),
    surfaces: Object.freeze<PlacementSurface[]>(["top"]),
    // 3 × 3 × 3 cells fit the 2.68-wide, 2.36-high collision box (ADR 0217).
    clearance: Object.freeze({
      halfX: 1,
      halfZ: 1,
      height: clearanceHeight(body),
    }),
  }),
  chaseCamera: "mid",
  paintPolicy: dyeable("khaki"),
});

export const SUV_MOTION = motionLimitsOf(SUV_SPEC);

export const SUV_TYRES = tyreLimitsOf(SUV_SPEC);
