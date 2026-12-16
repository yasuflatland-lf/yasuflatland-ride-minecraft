import { length, type Vec2 } from "../shared/vec";
import {
  bodyLocalOf,
  type ContactHit,
  type NearbyEntity,
  withinContactHeight,
} from "./contact";
import type { VehicleBody } from "./profile";
import { isProtectedFromRam } from "./ram";
import { SPEC } from "./spec";

export function selectRepels(
  forward: Vec2,
  targets: readonly NearbyEntity[],
  body: Pick<VehicleBody, "front" | "rear" | "halfWidth">,
): ContactHit[] {
  const hits: ContactHit[] = [];
  for (const target of targets) {
    const { id, offset } = target;
    if (
      !target.hostile ||
      isProtectedFromRam(target) ||
      !withinContactHeight(offset.y)
    )
      continue;
    const { ahead, side } = bodyLocalOf(offset, forward);
    if (
      ahead < -body.rear - SPEC.repelMargin ||
      ahead > body.front + SPEC.repelMargin ||
      Math.abs(side) > body.halfWidth + SPEC.repelMargin
    )
      continue;
    const distance = length(offset);
    const direction =
      distance === 0
        ? forward
        : { x: offset.x / distance, z: offset.z / distance };
    hits.push({
      id,
      damage: SPEC.repelDamage,
      push: {
        x: direction.x * SPEC.repelPush,
        z: direction.z * SPEC.repelPush,
      },
      pushUp: SPEC.repelPushUp,
    });
  }
  return hits;
}
