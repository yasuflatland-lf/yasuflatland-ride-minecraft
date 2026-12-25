// Tuning values the vehicle core reads (ADR 0055). See docs/adr/0002-0008 for the rationale.
import { LIGHT_SWITCH_COOLDOWN_TICKS } from "../shared/debounce";
import { hitRule, TAKE_BACK_PACE } from "../shared/hitCounter";
import { seconds, ticks } from "../shared/ticks";

const stoppedSpeed = 0.005; // blocks/tick below which a vehicle counts as stopped (ADR 0063)

export const SPEC = Object.freeze({
  // One second covers a transient engine failure. An older departure box no longer matches where players stand.
  oneShotRetryTicks: ticks(20),
  // Input (ADR 0018)
  throttleDeadzone: 0.1,
  throttleFullAt: 0.5,
  sidewaysAngle: 20, // degrees from horizontal within which the stick only steers and creeps
  // Collisions (ADR 0006)
  targetHalfWidth: 0.45,
  ramMinSpeed: 0.15,
  stoppedSpeed,
  // Ignore idle and handbrake jitter when checking a roof tent host.
  hostMovingSpeed: 2 * stoppedSpeed,
  ramCooldown: ticks(10),
  ramDamagePerSpeed: 20,
  ramPushBase: 0.5,
  ramPushPerSpeed: 2.5,
  ramPushUp: 0.35,
  ramMinDy: -0.5,
  ramMaxDy: 1.8,
  // Hostile mobs near occupied vehicles (ADR 0269)
  repelMargin: 1.5,
  repelInterval: ticks(10),
  repelDamage: 4,
  repelPush: 0.8,
  repelPushUp: 0.3,
  // Placing and picking up vehicles (ADR 0008)
  placementWaterClimb: 16, // cells a placement climbs a water column to find its surface (ADR 0051)
  takeBack: hitRule(
    TAKE_BACK_PACE.hits,
    TAKE_BACK_PACE.resetTicks,
    "perPlayer",
  ),
  seatExit: {
    // A player's box is 0.6 wide; the margin keeps a box that only touches a cell
    // boundary from counting the next column (ADR 0141).
    halfWidth: 0.299,
    // Tracks on a block lower than a full one (a dirt path, farmland, mud, soul sand or a
    // bottom slab) stand inside its row at least half a block up (ADR 0136), so the
    // exit's floor-height cell beside them is that ground block, not the space above it.
    raisedFloor: 0.5,
  },
  headlightSwitchCooldown: LIGHT_SWITCH_COOLDOWN_TICKS,
  boosterSwitchCooldown: LIGHT_SWITCH_COOLDOWN_TICKS,
  equipmentSwitchCooldown: LIGHT_SWITCH_COOLDOWN_TICKS, // shared by equipment switches, separate from lights (ADR 0171)
  waterBreathingInterval: ticks(20),
  waterBreathingTicks: ticks(60),
  fireResistanceTicks: seconds(12), // Keep the HUD badge above its 10-second blink window (ADR 0150).
  damageResistanceTicks: seconds(12), // Same badge timing as fire resistance (ADR 0268).
  // Driver handover in flight (ADR 0078)
  driverHandoverTicks: ticks(6), // Bedrock moves a passenger into seat 0 within 5 ticks (ADR 0019), plus one of margin
  // Vehicle limit (ADR 0038, ADR 0066)
  maxUnownedVehicles: 10, // vehicles with no owner (summoned, or placed before ADR 0066), all kinds together
  maxEvicted: 64, // evicted vehicles remembered until their chunk loads; one dropped from the list joins again as the oldest when it loads
  // Hints near a vehicle (ADR 0086)
  hintCheckInterval: ticks(5), // 0.25 s is quick enough for a walking player and spares the per-tick scan
  hintRefreshTicks: ticks(40), // assumes the action bar stays up longer than 2 s, which is undocumented and not yet measured (ADR 0086)
  hintShowTicks: ticks(100), // A hint keeps being re-sent after a player comes near; then it fades until they leave or pick up another item
  hintExitMargin: 0.5, // blocks past the reach a shown hint keeps showing, so standing on the edge does not flicker
  navGuideInterval: ticks(40),
  navMapDelay: ticks(2),
  radarRadius: 128,
  radarScanInterval: ticks(20),
  radarClusterRadius: 48,
  radarQuietTicks: ticks(60),
} as const);
