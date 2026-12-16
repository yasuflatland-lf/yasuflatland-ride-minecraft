// Select targets in a rectangle in front of the vehicle (behind it when reversing) and decide the damage and push (ADR 0006).
import type { Vec2 } from "../shared/vec";
import {
  bodyLocalOf,
  type ContactHit,
  type NearbyEntity,
  withinContactHeight,
} from "./contact";
import { RamCooldowns } from "./cooldowns";
import {
  ramHalfWidthLimit,
  type VehicleBody,
  type VehicleProfile,
} from "./profile";
import { SPEC } from "./spec";

/**
 * Riders of a vehicle are never rammed (ADR 0006). A deck seat is not a
 * vehicle seat, so its rider is treated like a target on foot until the
 * product decides otherwise.
 */
export function isProtectedFromRam(target: NearbyEntity): boolean {
  return target.mount === "vehicle";
}

export function ramDamage(speed: number): number {
  return Math.max(1, Math.round(Math.abs(speed) * SPEC.ramDamagePerSpeed));
}

/**
 * Forward, the shared SPEC.ramMinSpeed keeps creeping and the step bump (both at
 * or below it) from ramming. Reverse never creeps or bumps, so each kind sets a
 * threshold below its own full reverse speed (ADR 0006, 0050).
 */
export function ramsAt(speed: number, minReverseSpeed: number): boolean {
  return speed > SPEC.ramMinSpeed || -speed > minReverseSpeed;
}

export function selectHits(
  f: Vec2,
  speed: number,
  targets: readonly NearbyEntity[],
  lastHit: ReadonlyMap<string, number>,
  tick: number,
  body: Pick<VehicleBody, "front" | "rear" | "halfWidth">,
  minReverseSpeed: number,
): ContactHit[] {
  if (!ramsAt(speed, minReverseSpeed)) return [];
  const dir = Math.sign(speed);
  const reach = (dir > 0 ? body.front : body.rear) + SPEC.targetHalfWidth;
  const halfWidth = body.halfWidth + SPEC.targetHalfWidth;
  const damage = ramDamage(speed);
  const pushSpeed =
    dir * (SPEC.ramPushBase + Math.abs(speed) * SPEC.ramPushPerSpeed);
  const push = { x: f.x * pushSpeed, z: f.z * pushSpeed };
  const hits: ContactHit[] = [];
  for (const t of targets) {
    if (isProtectedFromRam(t)) continue;
    const local = bodyLocalOf(t.offset, f);
    const ahead = local.ahead * dir;
    if (ahead < 0 || ahead > reach || Math.abs(local.side) > halfWidth)
      continue;
    if (!withinContactHeight(t.offset.y)) continue;
    const last = lastHit.get(t.id);
    if (last !== undefined && tick - last < SPEC.ramCooldown) continue;
    hits.push({ id: t.id, damage, push, pushUp: SPEC.ramPushUp });
  }
  return hits;
}

export class RamSensor {
  private readonly cooldowns = new RamCooldowns();

  constructor(private readonly profile: VehicleProfile) {}

  hits(
    tick: number,
    speed: number,
    nearby: () => readonly NearbyEntity[],
    f: Vec2,
    halfWidth: number | undefined,
  ): ContactHit[] {
    this.cooldowns.prune(tick);
    // selectHits checks the speed too; checking here skips the nearby() query.
    const { body, ramMinReverseSpeed } = this.profile;
    if (!ramsAt(speed, ramMinReverseSpeed)) return [];
    const hits = selectHits(
      f,
      speed,
      nearby(),
      this.cooldowns.recent,
      tick,
      {
        front: body.front,
        rear: body.rear,
        halfWidth: Math.min(
          halfWidth ?? body.halfWidth,
          ramHalfWidthLimit(this.profile),
        ),
      },
      ramMinReverseSpeed,
    );
    this.cooldowns.record(hits, tick);
    return hits;
  }
}
