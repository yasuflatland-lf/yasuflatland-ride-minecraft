import { dyeable } from "../../../shared/paint";
import { motionLimitsOf } from "../../motion/limits";
import {
  clearanceHeight,
  type PlacementLiquid,
  type PlacementSurface,
} from "../../placement/placement";
import type { VehicleProfile } from "../../profile";
import { halfSmallestSeatGap } from "../../seats";
import { SPORTSBOAT_EQUIPMENT } from "./equipment";
import { SPORTSBOAT_SPEC } from "./spec";

const body = Object.freeze({
  front: SPORTSBOAT_SPEC.hull.ramFront,
  rear: SPORTSBOAT_SPEC.hull.ramFront,
  halfWidth: SPORTSBOAT_SPEC.hull.ramHalfWidth,
  height: SPORTSBOAT_SPEC.hull.collisionHeight,
});

// Must match minecraft:rideable in packs/yasu_ride_bp/entities/yasu_ride/sportsboat.se.json. The front z follows ADR 0176; the rear seats are the SUV's first x/z, no doors (ADR 0051).
const positions = Object.freeze([
  { x: -0.38, z: 0.1625 },
  { x: 0.38, z: 0.1625 },
  { x: -0.38, z: -0.8 },
  { x: 0.38, z: -0.8 },
]);

/** The sports boat's own values (ADR 0051), written out even where they equal the SUV's today. */
export const SPORTSBOAT_PROFILE: VehicleProfile = Object.freeze({
  kind: "sportsboat",
  ridersFireProof: true,
  fleetLimit: 1, // Per player (ADR 0066).
  body,
  footprint: SPORTSBOAT_SPEC.hull.footprint,
  ramMinReverseSpeed: SPORTSBOAT_SPEC.ramMinReverseSpeed,
  seats: Object.freeze({ positions }),
  // A player picks a rear seat by aiming at it (ADR 0120).
  boarding: Object.freeze({
    order: "chosen",
    aimHeight: SPORTSBOAT_SPEC.seatHeight,
    aimRadius: halfSmallestSeatGap(positions),
  }),
  // Every 4 blocks from 4 to 60 ahead, in two beams 3 blocks either side of the center line (ADR 0051).
  beams: Object.freeze({
    reach: Object.freeze([
      4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 52, 56, 60,
    ]),
    lanes: Object.freeze([-3, 3]),
  }),
  // At the water surface from the bed, the water, or the side of a shore; on land from a top face (ADR 0051).
  placement: Object.freeze({
    liquids: Object.freeze(new Set<PlacementLiquid>(["water", "lava"])),
    surfaces: Object.freeze<PlacementSurface[]>(["water", "lava", "top"]),
    // 3 × 2 × 3 cells fit the 2.2-wide, 1.2-high collision box (ADR 0051).
    clearance: Object.freeze({
      halfX: 1,
      halfZ: 1,
      height: clearanceHeight(body),
    }),
  }),
  equipment: SPORTSBOAT_EQUIPMENT,
  placementGift: "sportsboat_equipment_box",
  chaseCamera: "near",
  paintPolicy: dyeable("black"), // ADR 0051, 0076
});

/** The sports boat's motion limits, read from SPORTSBOAT_SPEC (ADR 0087). */
export const SPORTSBOAT_MOTION = motionLimitsOf(SPORTSBOAT_SPEC);
