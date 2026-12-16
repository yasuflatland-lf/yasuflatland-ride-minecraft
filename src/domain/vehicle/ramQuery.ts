import { ramHalfWidthLimit, type VehicleProfile } from "./profile";
import { SPEC } from "./spec";

const RAM_HEIGHT_REACH = Math.max(
  Math.abs(SPEC.ramMinDy),
  Math.abs(SPEC.ramMaxDy),
);

/**
 * Reaches the far corners of every profile's contact box, widened by `margin`
 * on each side, at either height bound and its maximum ram half width, so
 * every drive-reported width is covered by the world query (ADR 0006, 0180,
 * 0269).
 */
export function ramQueryRadius(
  profiles: readonly VehicleProfile[],
  margin: number = SPEC.targetHalfWidth,
): number {
  return Math.max(
    ...profiles.map((profile) =>
      Math.hypot(
        Math.max(profile.body.front, profile.body.rear) + margin,
        ramHalfWidthLimit(profile) + margin,
        RAM_HEIGHT_REACH,
      ),
    ),
  );
}
