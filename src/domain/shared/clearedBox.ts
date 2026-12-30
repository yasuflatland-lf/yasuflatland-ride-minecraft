import { ticks } from "./ticks";
import type { Vec3 } from "./vec";

// ADR 0137 records the drop distance and delay measured in game.
const DROP_MARGIN = 1;
const DROP_WINDOW_TICKS = ticks(1);

/** Cells changed on one tick, with an exclusive maximum. */
export type ClearedBox = Readonly<{
  dimensionId: string;
  min: Vec3;
  max: Vec3;
  tick: number;
}>;

export function isExpired(box: ClearedBox, now: number): boolean {
  return now - box.tick > DROP_WINDOW_TICKS;
}

export function dropsFrom(
  box: ClearedBox,
  spawn: Readonly<{ dimensionId: string; at: Vec3; tick: number }>,
): boolean {
  const { min, max } = box;
  const { at, tick, dimensionId } = spawn;
  return (
    dimensionId === box.dimensionId &&
    tick >= box.tick &&
    !isExpired(box, tick) &&
    at.x >= min.x - DROP_MARGIN &&
    at.x <= max.x + DROP_MARGIN &&
    at.y >= min.y - DROP_MARGIN &&
    at.y <= max.y + DROP_MARGIN &&
    at.z >= min.z - DROP_MARGIN &&
    at.z <= max.z + DROP_MARGIN
  );
}

export function joined(
  last: ClearedBox,
  next: ClearedBox,
): ClearedBox | undefined {
  if (
    last.dimensionId !== next.dimensionId ||
    last.tick !== next.tick ||
    last.min.x !== next.min.x ||
    last.max.x !== next.max.x ||
    last.min.z !== next.min.z ||
    last.max.z !== next.max.z ||
    last.max.y < next.min.y ||
    next.max.y < last.min.y
  )
    return undefined;
  return {
    dimensionId: last.dimensionId,
    tick: last.tick,
    min: last.min.y <= next.min.y ? last.min : next.min,
    max: last.max.y >= next.max.y ? last.max : next.max,
  };
}
