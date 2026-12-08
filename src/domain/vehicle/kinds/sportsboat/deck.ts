// Collision floor geometry and water-relative hold height for a stopped sports boat (ADR 0063).

import { cellOf } from "../../../shared/cells";
import { PIXELS_PER_BLOCK } from "../../../shared/units";
import { clamp, forward, type Vec2 } from "../../../shared/vec";
import type { DeckBlock, DockCell, HoldPose } from "../../dock/floor";
import { toLocal } from "../../seats";
import { SPORTSBOAT_SPEC } from "./spec";

/** In blocks from the boat origin: x = left, z = forward; height is the collision top including the teak. */
export interface DeckPart {
  readonly halfWidth: number;
  readonly zMin: number;
  readonly zMax: number;
  readonly height: number;
}

/** One walkable rectangle in model pixels: x = left, z = forward, floor = top of the floor cube. */
export interface DeckRectPx {
  readonly halfWidth: number;
  readonly zMin: number;
  readonly zMax: number;
  readonly floor: number;
}

/** The measured teak surface above the floor cube (ADR 0063). */
const TEAK_PX = 0.3;

export function deckPart(rect: DeckRectPx): DeckPart {
  return {
    halfWidth: rect.halfWidth / PIXELS_PER_BLOCK,
    zMin: rect.zMin / PIXELS_PER_BLOCK,
    zMax: rect.zMax / PIXELS_PER_BLOCK,
    height: (rect.floor + TEAK_PX) / PIXELS_PER_BLOCK,
  };
}

const WATER_OFFSETS = [2, 1, 0, -1] as const;

export const DECK = Object.freeze({
  margin: SPORTSBOAT_SPEC.deckMargin,
  // Hand-derived (rounded) from tools/gen_sportsboat.py;
  // tests/packs/sportsboatDeck.test.ts spot-checks them against the shipped geometry.
  parts: Object.freeze<DeckPart[]>([
    deckPart({ halfWidth: 15.36, zMin: -44, zMax: 14, floor: 9 }),
    deckPart({ halfWidth: 3.52, zMin: 14, zMax: 18, floor: 11 }),
    deckPart({ halfWidth: 11.04, zMin: 18, zMax: 40, floor: 11 }),
  ]),
});

// A covered cell center lies inside a grown part, so it is no farther from the
// pose than that part's farthest corner, whatever the yaw. Today that is the
// cockpit's (1.26, -3.05), about 3.3 blocks; deriving the radius keeps the scan
// wide enough if a part grows.
const SCAN_RADIUS = Math.max(
  ...DECK.parts.map((part) =>
    Math.hypot(
      part.halfWidth + DECK.margin,
      Math.max(Math.abs(part.zMin), Math.abs(part.zMax)) + DECK.margin,
    ),
  ),
);

function covers(part: DeckPart, local: Vec2): boolean {
  return (
    Math.abs(local.x) <= part.halfWidth + DECK.margin &&
    local.z >= part.zMin - DECK.margin &&
    local.z <= part.zMax + DECK.margin
  );
}

/** First and last block whose center lies within the scan radius of `center`. */
function scanRange(center: number): readonly [number, number] {
  return [
    // Math.ceil gives -0 between -1 and 0, which would leak into cell keys.
    Math.ceil(center - SCAN_RADIUS - 0.5) || 0,
    Math.floor(center + SCAN_RADIUS - 0.5),
  ];
}

export function floorCells(pose: HoldPose): DockCell<DeckBlock>[] {
  const f = forward(pose.yaw);
  const [xMin, xMax] = scanRange(pose.x);
  const [zMin, zMax] = scanRange(pose.z);
  const cells: DockCell<DeckBlock>[] = [];
  for (let x = xMin; x <= xMax; x++) {
    for (let z = zMin; z <= zMax; z++) {
      const local = toLocal({ x: x + 0.5 - pose.x, z: z + 0.5 - pose.z }, f);
      const heights = DECK.parts
        .filter((part) => covers(part, local))
        .map((part) => part.height);
      if (heights.length === 0) continue;
      const top = pose.y + Math.max(...heights);
      const y = Math.floor(top);
      const height = clamp(
        Math.round((top - y) * PIXELS_PER_BLOCK),
        1,
        PIXELS_PER_BLOCK,
      );
      cells.push({ ...cellOf({ x, y, z }), block: { type: "deck", height } });
    }
  }
  return cells;
}

export function holdHeight(
  feetY: number,
  waterAt: (dy: number) => boolean,
): number | undefined {
  for (const dy of WATER_OFFSETS) {
    if (waterAt(dy))
      return Math.floor(feetY + dy) + 1 - SPORTSBOAT_SPEC.deckDraft;
  }
  return undefined;
}
