import { soundId } from "../shared/soundId";
import { ticks } from "../shared/ticks";

export const TOILET_SPEC = Object.freeze({
  // The 8.06 px seat top minus the 0.24-block rider offset (ADR 0122), rounded.
  seat: Object.freeze({ x: 0, y: 0.264, z: -0.1 }),
  flushTicks: ticks(100),
  scanTicks: ticks(2),
  // Keep the front exit search independent of other furniture tuning (ADR 0050).
  exitFrontOffset: 1,
  exitSearchRadius: 4,
  exitSearchUp: 4,
  exitSearchDown: 8,
  flushSound: soundId("yasu_ride.toilet_flush"),
});

export const WASHSTAND_SPEC = Object.freeze({
  runTicks: ticks(100),
  runSound: soundId("yasu_ride.washstand_water"),
});
