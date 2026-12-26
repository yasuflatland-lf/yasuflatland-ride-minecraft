import type { Cell } from "../../shared/cells";
import type { Size } from "../box";
import type { Facing } from "../rotation/facing";

export function isDoor(typeId: string): boolean {
  return typeId.endsWith("_door");
}

const priority: readonly Facing[] = ["south", "west", "north", "east"];

export function frontFromDoors(
  doors: readonly Cell[],
  size: Size,
): Facing | undefined {
  if (doors.length === 0) return undefined;
  const sides = priority.map((facing) => ({
    facing,
    distance: Infinity,
    count: 0,
    lowest: Infinity,
  }));
  for (const { x, y, z } of doors) {
    const distance = {
      south: size.z - 1 - z,
      west: x,
      north: z,
      east: size.x - 1 - x,
    };
    const side = sides.reduce((best, next) =>
      distance[next.facing] < distance[best.facing] ? next : best,
    );
    side.distance = Math.min(side.distance, distance[side.facing]);
    side.count++;
    side.lowest = Math.min(side.lowest, y);
  }
  // Stable sorting preserves the same priority used for corner doors.
  return sides.sort(
    (a, b) =>
      a.distance - b.distance || b.count - a.count || a.lowest - b.lowest,
  )[0]?.facing;
}
