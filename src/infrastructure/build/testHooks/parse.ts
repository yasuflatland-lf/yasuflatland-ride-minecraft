import { FACINGS, type Facing } from "../../../domain/build/rotation/facing";
import type { BlockFace } from "../../../domain/shared/blockFace";

export function parseFacing(value: string): Facing | undefined {
  return FACINGS.find((facing) => facing === value.toLowerCase());
}

export function parseBlockFace(value: string): BlockFace | undefined {
  const face = value.toLowerCase();
  switch (face) {
    case "up":
    case "down":
    case "north":
    case "south":
    case "east":
    case "west":
      return face;
    default:
      return undefined;
  }
}
