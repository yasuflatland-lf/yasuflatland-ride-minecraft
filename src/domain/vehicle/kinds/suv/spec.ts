import { ticks } from "../../../shared/ticks";
import { BoostRule } from "../../motion/boost";
import { MOTION } from "../../motion/constants";
import { transformingSpecOf } from "../../motion/transforming";
import { submergePolicy } from "../../motion/water";

// Measured from the assembled plates by tools/suv_plate_envelope.py (ADR 0267).
const HITBOX_FRONT = 1.37;

// The SUV's own tuning values (ADR 0055). See docs/adr/0002-0008 for the rationale.
export const SUV_SPEC = Object.freeze({
  // Driving (ADR 0002)
  maxSpeed: 0.9, // blocks/tick
  maxReverse: 0.2,
  ramMinReverseSpeed: 0.15, // blocks/tick; rams only while reversing faster than this (ADR 0006)
  accel: 0.0225,
  reverseAccel: 0.01125,
  brake: 0.04,
  drag: 0.02,
  turnRate: 6, // degrees/tick at full steering input
  steerFullSpeed: 0.08, // Full steering effect at or above this speed
  grip: 0.6,
  handbrakeGrip: 0.04,
  creepSpeed: 0.12, // Below SPEC.ramMinSpeed, so creeping never rams (ADR 0006)
  // Steps (ADR 0004)
  hitboxFront: HITBOX_FRONT,
  stepLaneOffset: 0.8,
  carHeight: 2.41,
  // Collisions (ADR 0006)
  bodyFront: 3.17, // encloses the shell and lamps (ADR 0267)
  bodyHalfWidth: 1.38, // includes protruding wheel hubs in body and ram probes (ADR 0267)
  footprint: 3.81, // encloses all rotated corners, including folded hover glow and the extended axle (ADRs 0267, 0218)
  roofTentRoofHeight: 2.4189544392523366,
  // Align the platform right edge with the hardtop; the left overhang clears the ladder.
  roofTentAnchorX: 1.071125,
  roofTentAnchorZ: -0.996875, // Center the platform on the hardtop span.
  roofTentShell: "raised",
  roofTentLadder: true,
  // Profile x points left; match the model foot's pivot offset and outward run.
  roofTentEntranceX: 3.526625,
  roofTentEntranceZ: -1.371875,
  // Headlights (ADR 0020)
  headlightReach: Object.freeze([4, 9, 15, 21, 27] as const), // blocks ahead of the vehicle's center, one light block each; 6 apart, the road surface between them stays at level 9 or brighter (ADR 0024)
  // Flight (ADR 0021)
  doubleTapTicks: ticks(8), // A second Jump press within this many ticks toggles flight
  takeoffTicks: ticks(20),
  takeoffClimb: 0.075, // blocks/tick; 20 ticks lift the vehicle 1.5 blocks
  landingSink: 0.15, // blocks/tick
  maxClimb: 0.3, // blocks/tick, up or down, with Jump held or the stick pulled back (ADR 0032)
  // Engine drag per tick with gravity off. The `cruise` step of the flight_course
  // in-game test reports the measured horizontal value.
  flightDrag: 0.91,
  flightVerticalDrag: 0.98,
  // Submarine (ADR 0040)
  maxWaterSpeed: 0.5, // blocks/tick
  // Engine drag per tick in water with gravity off, as the `dive` step of the
  // submarine_course in-game test measured it (0.833 horizontal, 0.836 vertical).
  waterDrag: 0.83,
  waterVerticalDrag: 0.84,
  floatDraft: 1.8075, // preserves the three-quarter-height float line (ADR 0267).
  // A floating submarine's feet sit fractionally into a shore step, so the
  // step top can be less than the half block above the feet where stepUp.ts
  // probes. Lowering the probe by this much starts it at the feet.
  submarineStepProbeDrop: 0.5, // blocks
  surfaceRise: 0.05, // blocks/tick; caps buoyancy both up and down
  floatGain: 0.25, // blocks/tick of buoyancy per block of depth off the float line
  // Banking in flight (ADR 0026) and under water (ADR 0044)
  maxBank: 30, // degrees at the full turn rate
  bankRate: 3, // nominal degrees/tick; smooth easing reaches full bank in 11 ticks
  // Landing gear (ADR 0033). Unfolding takes 1 s (ADR 0022), 3 blocks of
  // landing at landingSink, so the wheels come down a block above that.
  gearDownHeight: 4, // blocks of air below the vehicle within which landing unfolds the wheels
  gearProbeOffset: HITBOX_FRONT * (1 - 0.1 / 0.9), // keeps the probes inside the collision box (ADR 0267)
  bankSink: 0.03, // blocks/tick of altitude lost at full bank
} as const);

export const SUV_TRANSFORMING = transformingSpecOf(SUV_SPEC, {
  boost: new BoostRule(MOTION.boostFlightScale),
  bank: Object.freeze({
    maxBank: SUV_SPEC.maxBank,
    bankRate: SUV_SPEC.bankRate,
    bankSink: SUV_SPEC.bankSink,
    bankEasing: "smooth",
  }),
  waterPolicy: submergePolicy({
    water: { drag: SUV_SPEC.waterDrag, maxSpeed: SUV_SPEC.maxWaterSpeed },
    stepProbeDrop: SUV_SPEC.submarineStepProbeDrop,
  }),
});
