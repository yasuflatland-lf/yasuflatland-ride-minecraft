// Select targets in a rectangle in front of the vehicle (behind it when reversing) and decide the damage and push (ADR 0006).
import { Debounces } from "../shared/debounce";
import type { Vec2 } from "../shared/vec";
import {
  bodyLocalOf,
  type ContactHit,
  type NearbyEntity,
  withinContactHeight,
} from "./contact";
import { type ContactBody, contactBody, type VehicleProfile } from "./profile";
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
  isReady: (id: string) => boolean,
  body: ContactBody,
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
    if (!isReady(t.id)) continue;
    hits.push({ id: t.id, damage, push, pushUp: SPEC.ramPushUp });
  }
  return hits;
}

export class RamSensor {
  private readonly cooldowns = new Debounces<string>(SPEC.ramCooldown);

  constructor(private readonly profile: VehicleProfile) {}

  hits(
    tick: number,
    speed: number,
    nearby: () => readonly NearbyEntity[],
    f: Vec2,
    halfWidth: number | undefined,
  ): ContactHit[] {
    this.cooldowns.forgetIdle(tick);
    // selectHits checks the speed too; checking here skips the nearby() query.
    const { ramMinReverseSpeed } = this.profile;
    if (!ramsAt(speed, ramMinReverseSpeed)) return [];
    const hits = selectHits(
      f,
      speed,
      nearby(),
      (id) => this.cooldowns.ready(id, tick),
      contactBody(this.profile, halfWidth),
      ramMinReverseSpeed,
    );
    for (const hit of hits) this.cooldowns.record(hit.id, tick);
    return hits;
  }
}
