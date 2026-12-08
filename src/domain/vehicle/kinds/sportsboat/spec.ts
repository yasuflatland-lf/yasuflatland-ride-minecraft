const hull = Object.freeze({
  // collisionWidth and collisionHeight must equal minecraft:collision_box in
  // packs/yasu_ride_bp/entities/yasu_ride/sportsboat.se.json (tests/packs/sportsboat.test.ts).
  collisionWidth: 2.4,
  collisionHeight: 1.2,
  ramFront: 3.8, // ADR 0051
  ramHalfWidth: 1.17, // ADR 0051
  footprint: 3.89, // Farthest horizontal geometry vertex, rounded up to 0.01 blocks (ADR 0122).
  sternReach: 3.8, // Rearmost geometry vertex in blocks, rounded up to 0.01 blocks.
});

// The sports boat's own tuning values (ADR 0051, ADR 0087), written out even where they equal the SUV's today.
export const SPORTSBOAT_SPEC = Object.freeze({
  // Driving (ADR 0051)
  maxSpeed: 1.12, // ADR 0051
  maxReverse: 0.2, // ADR 0051
  ramMinReverseSpeed: 0.15, // blocks/tick; rams only while reversing faster than this (ADR 0006)
  accel: 0.0225, // ADR 0051
  reverseAccel: 0.01125, // Half of accel, as on land
  brake: 0.04,
  drag: 0.02,
  turnRate: 6, // degrees/tick at full steering input (ADR 0051)
  steerFullSpeed: 0.08,
  grip: 0.6,
  creepSpeed: 0.12, // Below SPEC.ramMinSpeed, so creeping never rams (ADR 0006)
  hull,
  icebreaker: Object.freeze({
    margin: 3, // Added left, right, up and ahead of the bow, never down (ADR 0171, ADR 0175).
    floorEpsilon: 0.01, // Tolerance of the hull floor row, like ADR 0155's floor(y + 0.01) ground rule.
    // Lifts a hull that sits too deep, in either mode: a trench can flood a hull after the mode
    // was switched off (ADR 0175). maxDepth is the depth of water over the feet. The at-rest draft
    // reached 0.531 blocks in #2631. maxLift is in blocks/tick, above ADR 0040's surfaceRise of 0.05.
    surfacing: Object.freeze({ maxDepth: 1.5, gain: 0.15, maxLift: 0.08 }),
    // The engine stops the square collision box between half its width and
    // half its diagonal ahead of the center, depending on yaw, well short of
    // ramFront. Start the strip at the box front to reach the block that stops
    // the boat (ADR 0171).
    probeNear: hull.collisionWidth / 2,
    probeAhead: 1, // Probe this far beyond ramFront (ADR 0171).
    // Sample near the feet and just under the collision box top.
    probeHeights: [0.1, hull.collisionHeight - 0.1],
    // A cut that leaves the bow blocked (a kept chest or laid block) repeats only after the
    // boat moves this far or this many ticks pass, instead of every tick (ADR 0171).
    recutDistance: 0.5,
    recutTicks: 20,
  }),
  // Water drag estimate (ADR 0053): boat_drag measured 0.833 at full speed,
  // 0.916-0.927 on the 3 ticks of every 14 at the top of the bob, and 0.815
  // the tick after; weight 0.1 keeps one bump to about +0.02 on the estimate.
  waterDragInitial: 0.83,
  waterDragMin: 0.7,
  waterDragMax: 0.95,
  waterDragSmoothing: 0.1,
  waterDragMinGiven: 0.05,
  // Attitude (ADR 0059, ADR 0061, ADR 0085)
  attitude: Object.freeze({
    /**
     * Degrees of bow rise while the forward speed grows by a full `accel` per
     * tick (the drive's limits). The owner found 7 too high (ADR 0085).
     */
    maxTrim: 3.5,
    /** Degrees per tick toward a higher trim, so the bow lifts in about 0.7 s. */
    trimRiseRate: 0.25,
    /** Degrees per tick toward a lower trim, so the bow settles in about 1.4 s. */
    trimSettleRate: 0.125,
    /** Degrees of roll in a turn at the full turn rate and top speed (ADR 0061). */
    maxRoll: 20,
    /** Degrees per tick, so a full roll builds up in half a second (ADR 0061). */
    rollRate: 2,
  }),
  riderLeanSteps: 5,
  riderPoseRefreshTicks: 20,
  // Boarding (ADR 0120)
  /** Rideable seat height above the boat origin (ADR 0264). */
  seatHeight: 0.95,
  // Deck (ADR 0063)
  /** Hold draft in blocks. The dev BDS mean was 0.457 over 240 ticks on 2026-12-08, within 0.02 (#2631). */
  deckDraft: 0.45,
  /** A 0.3-block margin covered 13 to 16 cells in the spike. */
  deckMargin: 0.3,
} as const);
