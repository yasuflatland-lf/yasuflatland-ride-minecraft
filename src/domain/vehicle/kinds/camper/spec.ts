import type { ExitRing } from "../../../shared/exitSearch";
import { ticks } from "../../../shared/ticks";
import { PIXELS_PER_BLOCK } from "../../../shared/units";
import { BoostRule } from "../../motion/boost";
import { MOTION } from "../../motion/constants";
import { transformingSpecOf } from "../../motion/transforming";
import { submergePolicy } from "../../motion/water";
import type { CampingGearId } from "./campingGear";

/**
 * Keeps the 16.22 px closed aisle at least the 9.6 px player width (0.6 block):
 * 16.22 - 6.6 = 9.62 px; the spike's 7 px slide would narrow it too far.
 */
export const DRAWER_SLIDE_PX = 6.6;

export const COUNTER_HEIGHT = 14;
export const DRAWER_CELL_LAYER = 1;
export const DRAWER_BOTTOM_Y = 17.25;
export const DRAWER_TOP_Y = 22.65;
export const DRAWER_FRONT_HEIGHT = 5.2;
export const DRAWER_BOX_LIFT = 0.25;
export const DRAWER_WALL_PX = 0.2;

// Room left has the model x sign; ahead negates model z. Virtual targets let
// one combined block distinguish the fronts and contents despite its single selection box.
export const DRAWER_HIT_PROFILE = Object.freeze({
  pixelsPerBlock: PIXELS_PER_BLOCK,
  counterHeight: COUNTER_HEIGHT,
  counterHalfWidth: 8,
  floorFootprintMargin: 1.5,
  frontLeftMin: 7,
  frontLeftMax: 7.35,
  frontAheadMin: -7.3,
  frontAheadMax: 6.4,
  frontHeight: DRAWER_FRONT_HEIGHT,
  frontBottom: {
    drawer_top: DRAWER_TOP_Y - DRAWER_CELL_LAYER * PIXELS_PER_BLOCK,
    drawer_bottom: DRAWER_BOTTOM_Y - DRAWER_CELL_LAYER * PIXELS_PER_BLOCK,
  },
  contentLeft: 2 + DRAWER_SLIDE_PX,
  contentAhead: -0.45,
  gear: {
    saucepan: { width: 6, height: 3 },
    mug_pair: { width: 4, height: 1.635 },
    sugar_pot: { width: 3, height: 4 },
    fruit_bowl: { width: 6, height: 3 },
    transistor_radio: { width: 6, height: 4 },
    book_stack: { width: 6, height: 3 },
    road_map: { width: 6, height: 1 },
    cushion: { width: 7, height: 3 },
    tissue_box: { width: 5, height: 3 },
    binoculars: { width: 5, height: 3 },
  },
});

const RIDEABLE_SEAT_HEIGHTS = Object.freeze({ front: 1.5, dinette: 1.2 });
// On the parked room's floor, below its roof (ADR 0068).
const ROOM_FEET = Object.freeze([0.5, 3.5] as const);

// The camper's own tuning values (ADR 0067). Values marked "as the SUV" repeat the SUV's
// numbers because the owner asked for the same behavior; they are not shared constants.
export const CAMPER_SPEC = Object.freeze({
  // Bedrock limits a dynamic string property to 32,767 UTF-8 bytes.
  decorMaxBytes: 32767,
  // Driving (ADR 0002, 0067)
  maxSpeed: 0.9, // blocks/tick, as the SUV (owner's choice)
  maxReverse: 0.15,
  // Three quarters of maxReverse, the SUV's ratio (0.15 / 0.2), so full reverse rams (ADR 0006)
  ramMinReverseSpeed: 0.1125,
  accel: 0.012, // 0.9 / 0.012 = 75 ticks, about 3.75 s to full speed at 20 tps; about half the SUV's 0.0225, for a heavy body
  reverseAccel: 0.006,
  brake: 0.04, // as the SUV
  drag: 0.02, // as the SUV
  turnRate: 4, // degrees/tick; a long body turns slower than the SUV's 6
  steerFullSpeed: 0.08, // as the SUV
  grip: 0.6, // as the SUV
  handbrakeGrip: 0.04, // as the SUV
  creepSpeed: 0.12, // as the SUV; below SPEC.ramMinSpeed (ADR 0006)
  // Body (model units / 16, tools/gen_camper.py)
  carHeight: 4.0, // the roof, 64 px up
  hitboxFront: 1.5, // the collision box's front; the step probe lifts the box, not the nose (ADR 0004)
  stepLaneOffset: 0.8,
  bodyFront: 3.7, // the front bumper
  bodyRear: 3.9, // the rear ladder
  bodyHalfWidth: 1.5, // the tires' outer faces
  // The camper's drive can move at most maxSpeed * MOTION.boostFlightScale / MOTION.frictionMin
  // = 0.9 * 3 / 0.2 = 13.5 blocks per tick, rounded up to 14.
  // The guard skips larger moves caused by outside forces like explosions or pistons.
  bodyGuardMaxTravel: 14,
  // The farthest corner: the body reaches 4.14 in camper.geo.json, and the outer bumper
  // stand-in boxes reach hypot(1.5, 3.7 + 0.5) = 4.46 (ADR 0116, 0122)
  footprint: 4.5,
  roofTentRoofHeight: 4.0, // Equals CAMPER_SPEC.carHeight: tools/gen_camper.py puts ROOF at 64 px.
  roofTentAnchorX: 0, // Centered between the roof edge rails.
  roofTentAnchorZ: -0.875, // Between the vent (-2..6 px) and rear rack (22..55 px) in tools/gen_camper.py.
  roofTentShell: "flat",
  roofTentLadder: false, // tools/gen_camper.py already supplies the rear ladder.
  roofTentEntranceX: -1.0625, // Midpoint of LADDER = (13, 21) px on the right; profile x points left.
  roofTentEntranceZ: -3.7, // At the ladder foot, ahead of bodyRear 3.9 and clear of the rack.
  headlightReach: Object.freeze([4, 9, 15, 21, 27] as const), // as the SUV (ADR 0020)
  // Bumper hitboxes (ADR 0084, 0116): 1 x 1 x 1 boxes side by side across the heading at
  // bodyFront, on the bumper stand-in entity, x from the row's middle
  bumperBoxXs: [-1, 0, 1],
  bumperBoxSize: 1,
  // Degrees past the 45-degree line before a turning camper's bumper stand-in swaps to the
  // other row axis, so steering along a diagonal does not respawn it every tick (ADR 0116)
  bumperTurnMargin: 5,
  // The car form's step probe climbs layers 0 and 1, so the nose can stop over a rise of up
  // to two blocks; the stand-in rises over that much ground under its middle box (ADR 0119)
  bumperMaxLift: 2,
  // Parked, the middle box stands in the front end wall's column: parking accepts ground
  // only in its foot, and the dock's wall blocks above would read as more ground (ADR 0119)
  bumperParkedMaxLift: 1,
  // Feet resting on a block top can read a hair below it.
  parkFeetSlack: 0.01,
  // Path, farmland, mud and soul sand tops need the floor in the next cell (ADR 0068).
  parkLowGround: 0.85,
  rideableSeatHeights: RIDEABLE_SEAT_HEIGHTS,
  roomFeet: ROOM_FEET,
  overflowExitSearch: {
    radius: 3, // Keep riders within a few steps of the door.
    up: 1, // A walkable step stays below the roof at layer 4.
    down: 3, // Deepest drop without fall damage.
  } satisfies ExitRing,
  doorStepPx: 8,
  seatAimHeight:
    (RIDEABLE_SEAT_HEIGHTS.front + RIDEABLE_SEAT_HEIGHTS.dinette) / 2,
  // Below half the smallest seat gap, hypot(0.25, 1.1) = 1.128, so aim balls never overlap.
  seatAimRadius: 0.5,
  // Hints (ADR 0086), in blocks
  bumperHintReach: 1.5,
  bumperHintFeet: [-1, 1.5], // from the ground in front of the bumper up to standing on a 1-block step
  seatHintReach: 1.5,
  seatHintFeet: ROOM_FEET,
  // Flight (ADR 0021, 0032), as the SUV
  doubleTapTicks: ticks(8),
  takeoffTicks: ticks(20),
  takeoffClimb: 0.075,
  landingSink: 0.15,
  maxClimb: 0.3,
  flightDrag: 0.91,
  flightVerticalDrag: 0.98,
  // Submarine (ADR 0040), as the SUV except the draft
  maxWaterSpeed: 0.5,
  waterDrag: 0.83,
  waterVerticalDrag: 0.84,
  floatDraft: 3.6, // leaves 0.4 blocks of roof above the surface
  submarineStepProbeDrop: 0.5,
  surfaceRise: 0.05,
  floatGain: 0.25,
  // Bank and landing gear (ADR 0026, 0033, 0044), as the SUV except the probe offset
  maxBank: 30,
  bankRate: 3,
  gearDownHeight: 4,
  gearProbeOffset: 1.2, // inside the 3-wide collision box, like the SUV's probes inside its own box (ADR 0267)
  bankSink: 0.03,
  // Doors (ADR 0068, 0094, 0105)
  doorSwingTicks: ticks(10), // one step of 0.1 per tick: half a second
  // Shower-toilet (ADR 0094)
  showerTicks: ticks(100), // 5 s at 20 ticks per second
  // Decor (ADR 0097)
  seatPressIdleTicks: ticks(10), // a held touch repeats every 4-6 ticks on mobile (ADR 0024)
} as const);

export const DRAWER_GEAR_IDS: ReadonlySet<CampingGearId> = new Set([
  "saucepan",
  "mug_pair",
  "sugar_pot",
  "fruit_bowl",
  "transistor_radio",
  "book_stack",
  "road_map",
  "cushion",
  "tissue_box",
  "binoculars",
]);

export const CAMPER_TRANSFORMING = transformingSpecOf(CAMPER_SPEC, {
  boost: new BoostRule(MOTION.boostFlightScale),
  bank: Object.freeze({
    maxBank: CAMPER_SPEC.maxBank,
    bankRate: CAMPER_SPEC.bankRate,
    bankSink: CAMPER_SPEC.bankSink,
    bankEasing: "constant",
  }),
  waterPolicy: submergePolicy({
    water: { drag: CAMPER_SPEC.waterDrag, maxSpeed: CAMPER_SPEC.maxWaterSpeed },
    stepProbeDrop: CAMPER_SPEC.submarineStepProbeDrop,
  }),
});
