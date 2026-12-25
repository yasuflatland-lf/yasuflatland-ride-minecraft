// Tuning values the shared motion functions read (ADR 0055). See docs/adr/0002-0008 for the rationale.
import { ticks } from "../../shared/ticks";
export const MOTION = Object.freeze({
  // Any tolerance would change which cell counts as the feet cell.
  waterFeetSlack: 0,
  // Step s is drawn about (8 - s) / 9 block high. Step 5 (0.33) is below the
  // scooter's 0.4 draft and step 4 (0.44) is not. The server omits this height.
  // On the dev BDS (2026-12-25), a driven scooter stayed on the floor over
  // steps 5-7. Without this rule it rose 0.033 block per tick.
  thinFlowFromStep: 5,
  boostFlightScale: 3,
  boostBleed: 0.1, // Share of normal top speed lost per tick while the cap falls.
  // The positive floor makes smooth banking settle instead of approaching forever (ADR 0213).
  bankSmooth: Object.freeze({
    minStep: 0.75,
    baseRateScale: 0.5,
    bellRateScale: 1.5,
    easeOutFraction: 0.5,
  }),
  mountAlignSpeed: 0.01, // Below this speed, align the vehicle with the driver's view on entry
  // Handbrake slides decay gradually even at zero drive speed (ADR 0270).
  restMaxSlide: 0.01, // Blocks per tick
  // Friction and walls (ADR 0003)
  defaultFriction: 0.69,
  frictionMin: 0.2, // Lowest surface the estimate learns (ADR 0082)
  frictionMax: 1,
  frictionEma: 0.2,
  airFriction: 0.91,
  airControl: 0.2,
  blockedAxisMin: 0.03,
  blockedRatio: 0.5,
  // Below this heading component along a wall, about 3 degrees from head-on,
  // a vehicle stops at the wall instead of sliding along it (ADR 0081).
  wallSlideMinCos: 0.05,
  // The engine zeroes a walled axis, so a kept ratio this low means a wall,
  // not a slow surface (ADR 0082).
  wallKeptMax: 0.15,
  // A uniform slow surface keeps the same ratio on every driven axis, up to
  // float rounding: 1 ulp in the script's float64, about 1e-7 relative after
  // the engine's float32 velocity. Ratios this close (relative) agree, so they
  // are a surface, not a wall (ADR 0082, #340).
  axisRatioTie: 1e-6,
  minExpectedForFriction: 0.05,
  // Steps (ADR 0004)
  stepVelocity: 0.75,
  oneStepVelocity: 0.45, // Peaks about 1.4 blocks up; 0.42, a player's jump, peaks at 1.25 (ADR 0035)
  stepTicks: ticks(10),
  stepMinSpeed: 0.15,
  stepLookaheadTicks: ticks(4),
  stepLookaheadMargin: 0.3,
  stepScanStep: 0.2,
} as const);
