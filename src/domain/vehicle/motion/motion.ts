// One tick of vehicle movement (ADR 0002, 0003, 0074, 0081, 0082).
import {
  clamp,
  clampLength,
  dot,
  forward,
  normalizeYaw,
  type Vec2,
} from "../../shared/vec";
import { MOTION } from "./constants";
import type { MotionLimits, TyreLimits } from "./limits";

export interface Medium {
  readonly drag: number;
  readonly maxSpeed: number;
  /**
   * Drag the per-axis wall check compares against, `drag` when absent. A
   * medium whose drag is estimated each tick sets it to the estimate the
   * estimator checked walls against, so one tick gets one wall decision
   * (ADR 0053).
   */
  readonly wallDrag?: number;
}

/** What the medium step reads from a kind's controls (ADR 0089). */
export interface MediumInput {
  readonly throttle: number;
  readonly steer: number;
  /** Move forward slowly at the creep speed instead of throttling (ADR 0018). */
  readonly creep: boolean;
}

/** What the ground step reads: the medium input plus the handbrake (ADR 0089). */
export interface GroundInput extends MediumInput {
  readonly handbrake: boolean;
}

export interface MotionState {
  readonly speed: number; // Internal forward/reverse speed (blocks/tick; negative means reverse)
  readonly yaw: number;
  readonly friction?: number; // Ground friction estimate; undefined until estimated
  // Velocity the script aimed for in the previous tick. Kept only when that
  // tick was on the ground: in the air the engine applies airFriction and only
  // airControl of the impulse, so the ratio would not measure ground friction.
  readonly expected?: Vec2;
  // Velocity the medium step aimed for in the previous tick, kept apart from
  // `expected` so its ratios never feed the ground friction estimate.
  readonly mediumExpected?: Vec2;
  readonly stepTicks: number; // Remaining ticks of control in the air after jumping up a step
}

export function initialMotion(yaw: number): MotionState {
  return { speed: 0, yaw: normalizeYaw(yaw), stepTicks: 0 };
}

/** Turns to a boarding driver's yaw when nearly stopped (ADR 0019). */
export function alignOnMount(
  state: MotionState,
  driverYaw: number,
): MotionState {
  return Math.abs(state.speed) < MOTION.mountAlignSpeed
    ? { ...state, yaw: normalizeYaw(driverYaw) }
    : state;
}

export interface Observation {
  velocity: Vec2;
  onGround: boolean;
  boostTouchdown?: "contact" | "grounded";
}
/** Height of the step to jump onto now: 0 for none (ADR 0004, 0035). */
export type StepProbe = (f: Vec2, speed: number) => 0 | 1 | 2;
export interface MotionResult {
  state: MotionState;
  forward: Vec2;
  impulse: Vec2;
  /** Upward velocity to give for a step jump this tick, 0 when not jumping (ADR 0004, 0035). */
  jumpVelocity: number;
}

export function updateSpeed(
  speed: number,
  throttle: number,
  creep: boolean,
  limits: MotionLimits,
  creepSpeed: number,
): number {
  if (creep) {
    if (speed >= creepSpeed)
      return Math.min(
        limits.maxSpeed,
        Math.max(creepSpeed, speed - limits.drag),
      );
    if (speed < 0) return Math.min(0, speed + limits.brake);
    return Math.min(creepSpeed, speed + limits.accel);
  }
  let s = speed;
  // A light brake must not slow the vehicle less than releasing the stick (ADR 0074).
  // Brake overshoot gave up to 17x normal accel/tick (behavior review 2026-11-30).
  if (throttle > 0)
    s =
      s < 0
        ? Math.min(0, s + Math.max(limits.drag, limits.brake * throttle))
        : s + limits.accel * throttle;
  else if (throttle < 0)
    s =
      s > 0
        ? Math.max(0, s - Math.max(limits.drag, limits.brake * -throttle))
        : s - limits.reverseAccel * -throttle;
  else s -= Math.sign(s) * Math.min(Math.abs(s), limits.drag);
  return clamp(s, -limits.maxReverse, limits.maxSpeed);
}

/** Steering is weaker at low speed and reversed when backing up. Left input (steer > 0) decreases yaw. */
export function steerYaw(
  yaw: number,
  speed: number,
  steer: number,
  limits: MotionLimits,
): number {
  const factor =
    Math.min(1, Math.abs(speed) / limits.steerFullSpeed) * Math.sign(speed);
  return normalizeYaw(yaw - steer * limits.turnRate * factor);
}

interface BlockedAxes {
  readonly x: boolean;
  readonly z: boolean;
}

/**
 * Which axes kept less than `keptRatio` of the velocity given on them. The
 * engine zeroes velocity per axis at walls, so x and z are checked
 * separately (ADR 0003, 0081).
 */
export function blockedAxes(
  v: Vec2,
  given: Vec2,
  keptRatio: number,
): BlockedAxes {
  const axisBlocked = (ve: number, ee: number) =>
    Math.abs(ee) > MOTION.blockedAxisMin && ve / ee < keptRatio;
  return { x: axisBlocked(v.x, given.x), z: axisBlocked(v.z, given.z) };
}

/** Whether either axis hit a wall (ADR 0003). */
export function hitWall(v: Vec2, given: Vec2, keptRatio: number): boolean {
  const axes = blockedAxes(v, given, keptRatio);
  return axes.x || axes.z;
}

/**
 * Walled axes on the ground. A wall zeroes its axis, so a driven axis is a
 * wall when it kept almost nothing, or when it kept less than `keptRatio`
 * while the other driven axis kept more, by more than rounding. A uniform
 * slowdown on every driven axis is a slow surface, which the friction
 * estimate learns (ADR 0082).
 */
export function groundWallAxes(
  v: Vec2,
  given: Vec2,
  keptRatio: number,
): BlockedAxes {
  const ratio = (ve: number, ee: number) =>
    Math.abs(ee) > MOTION.blockedAxisMin ? ve / ee : undefined;
  const rx = ratio(v.x, given.x);
  const rz = ratio(v.z, given.z);
  const wall = (r: number | undefined, other: number | undefined) =>
    r !== undefined &&
    (r < MOTION.wallKeptMax ||
      (r < keptRatio &&
        other !== undefined &&
        other >= keptRatio &&
        other - r > MOTION.axisRatioTie * other));
  return { x: wall(rx, rz), z: wall(rz, rx) };
}

/**
 * The internal speed after a wall hit (ADR 0081). With one axis blocked and
 * the heading still running along the wall, keep the speed whose free-axis
 * component matches the observed along-wall velocity; otherwise keep the
 * observed forward speed. Never raises the speed or changes its sign.
 */
export function speedAfterWall(
  speed: number,
  v: Vec2,
  f: Vec2,
  axes: BlockedAxes,
): number {
  const sgn = Math.sign(speed);
  if (sgn === 0) return 0;
  let kept = Math.max(0, sgn * dot(v, f));
  if (axes.x !== axes.z) {
    const fFree = axes.x ? f.z : f.x;
    const vFree = axes.x ? v.z : v.x;
    if (
      Math.abs(fFree) >= MOTION.wallSlideMinCos &&
      Math.sign(vFree) === Math.sign(fFree) * sgn
    )
      kept = Math.abs(vFree) / Math.abs(fFree);
  }
  return sgn * Math.min(Math.abs(speed), kept);
}

/**
 * The velocity a step aims for this tick: the forward component set to
 * the internal speed, `keepLat` of the sideways component of `v` kept,
 * and the length capped at `maxSpeed` (ADR 0002). A blocked tick passes
 * `keepLat` 0 (ADR 0081).
 */
export function targetVelocity(
  f: Vec2,
  speed: number,
  v: Vec2,
  keepLat: number,
  maxSpeed: number,
): Vec2 {
  const vLong = dot(v, f);
  return clampLength(
    {
      x: f.x * speed + (v.x - f.x * vLong) * keepLat,
      z: f.z * speed + (v.z - f.z * vLong) * keepLat,
    },
    maxSpeed,
  );
}

export function stepMotion(
  prev: MotionState,
  input: GroundInput,
  obs: Observation,
  probe: StepProbe,
  limits: MotionLimits,
  tyres: TyreLimits,
): MotionResult {
  let speed = updateSpeed(
    prev.speed,
    input.throttle,
    input.creep,
    limits,
    tyres.creepSpeed,
  );
  const yaw = steerYaw(prev.yaw, speed, input.steer, limits);
  const f = forward(yaw);
  const v = obs.velocity;

  // Distinguish friction from wall collisions by how much of the previous
  // tick's given velocity remains (ADR 0003, 0082).
  // The last ground estimate can be from a different surface or a launch
  // under acceleration, so start estimating again after a boosted landing.
  let friction = obs.boostTouchdown === "contact" ? undefined : prev.friction;
  let blocked = false;
  if (prev.expected && obs.onGround) {
    const e = prev.expected;
    const limit = (friction ?? MOTION.defaultFriction) * MOTION.blockedRatio;
    const axes = groundWallAxes(v, e, limit);
    blocked = axes.x || axes.z;
    if (blocked) {
      // While colliding, freeze the friction estimate (ADR 0003) and slide
      // along the wall (ADR 0081).
      speed = speedAfterWall(speed, v, f, axes);
    } else {
      const eLen2 = e.x * e.x + e.z * e.z;
      if (eLen2 > MOTION.minExpectedForFriction ** 2) {
        const r = clamp(
          dot(v, e) / eLen2,
          MOTION.frictionMin,
          MOTION.frictionMax,
        );
        friction =
          friction === undefined
            ? r
            : friction * (1 - MOTION.frictionEma) + r * MOTION.frictionEma;
      }
    }
  }
  const applied = obs.onGround
    ? (friction ?? MOTION.defaultFriction)
    : MOTION.airFriction;

  // Steps (ADR 0004, 0035)
  let jumpVelocity = 0;
  let stepTicks = prev.stepTicks;
  const height =
    input.throttle > 0 && speed >= 0 && obs.onGround ? probe(f, speed) : 0;
  if (height > 0) {
    jumpVelocity = height === 2 ? MOTION.stepVelocity : MOTION.oneStepVelocity;
    speed = Math.max(speed, MOTION.stepMinSpeed);
    stepTicks = MOTION.stepTicks;
  }
  const stepping = stepTicks > 0;
  if (stepping) stepTicks--;

  const grip = input.handbrake ? tyres.handbrakeGrip : limits.grip;
  // A blocked tick carries no sideways velocity, so the along-wall speed
  // stays at its impact value (ADR 0081).
  const keepLat = stepping || blocked ? 0 : 1 - grip;
  const target = targetVelocity(f, speed, v, keepLat, limits.maxSpeed);
  // Pre-divide by friction so the velocity left after the engine applies
  // friction this tick is the target.
  const given = { x: target.x / applied, z: target.z / applied };
  const control = obs.onGround || stepping ? 1 : MOTION.airControl;
  // Bedrock drags the observed velocity before adding the impulse. At
  // boosted touchdown, use air retention for the contact tick and derive
  // ground retention from the steady-speed estimate for the next tick.
  const retention =
    obs.boostTouchdown === "contact"
      ? MOTION.airFriction
      : clamp(2 - 1 / applied, 0, 1);
  const impulse = obs.boostTouchdown
    ? { x: target.x - v.x * retention, z: target.z - v.z * retention }
    : { x: (given.x - v.x) * control, z: (given.z - v.z) * control };
  return {
    state: {
      ...prev,
      speed,
      yaw,
      friction,
      expected:
        obs.onGround && obs.boostTouchdown !== "contact" ? given : undefined,
      mediumExpected: undefined,
      stepTicks,
    },
    forward: f,
    jumpVelocity,
    impulse,
  };
}

/**
 * One tick of horizontal movement in a medium whose engine drag the script
 * pre-divides: air or water with gravity off, or a buoyant hull (ADR 0021,
 * 0053, 0075). There is no ground friction to estimate, so the impulse is
 * pre-divided by the medium's drag and applied in full. The handbrake does
 * not exist here. Walls are detected per axis against the medium's wall
 * drag and slid along as on the ground (ADR 0003, 0081). Step rise is
 * handled by the aggregate.
 */
export function stepMediumMotion(
  prev: MotionState,
  input: MediumInput,
  v: Vec2,
  medium: Medium,
  limits: MotionLimits,
  creepSpeed: number,
): MotionResult {
  // Without the cap, speed keeps climbing toward limits.maxSpeed under water
  // while clampLength hides it, and a released throttle coasts at full water
  // speed until speed falls back below maxWaterSpeed. Reverse is capped the
  // same way, since limits.maxReverse can exceed the medium's maxSpeed.
  const maxSpeed = Math.min(limits.maxSpeed, medium.maxSpeed);
  let speed = clamp(
    updateSpeed(prev.speed, input.throttle, input.creep, limits, creepSpeed),
    -maxSpeed,
    maxSpeed,
  );
  const yaw = steerYaw(prev.yaw, speed, input.steer, limits);
  const f = forward(yaw);
  const axes: BlockedAxes =
    prev.mediumExpected === undefined
      ? { x: false, z: false }
      : blockedAxes(
          v,
          prev.mediumExpected,
          (medium.wallDrag ?? medium.drag) * MOTION.blockedRatio,
        );
  const blocked = axes.x || axes.z;
  if (blocked) speed = speedAfterWall(speed, v, f, axes);
  // A blocked tick carries no sideways velocity (ADR 0081).
  const keepLat = blocked ? 0 : 1 - limits.grip;
  const target = targetVelocity(f, speed, v, keepLat, maxSpeed);
  const given = {
    x: target.x / medium.drag,
    z: target.z / medium.drag,
  };
  return {
    state: {
      ...prev,
      speed,
      yaw,
      expected: undefined,
      mediumExpected: given,
      stepTicks: 0,
    },
    forward: f,
    jumpVelocity: 0,
    impulse: { x: given.x - v.x, z: given.z - v.z },
  };
}
