import { cellOf } from "../../shared/cells";
// Where a vehicle goes when its item is used on a block (ADR 0008, ADR 0051),
// and whether there is room for it there.

import { anchorCell, type BlockFace, isTopFace } from "../../shared/blockFace";
import type { Vec3 } from "../../shared/vec";
import type { VehicleBody } from "../profile";
import { SPEC } from "../spec";

type IsAir = (dx: number, dy: number, dz: number) => boolean;

/**
 * The cells that must be air for a kind to be placed: -halfX..halfX,
 * -halfZ..halfZ, and 1..height above the block. Height is derived from the
 * kind's body height; the half sizes are per kind and checked against the
 * collision boxes by tests/packs/placementClearance.test.ts (ADR 0055).
 */
interface Clearance {
  readonly halfX: number;
  readonly halfZ: number;
  readonly height: number;
}

// The cells 1..height above the block must hold the whole collision box.
export function clearanceHeight(body: Pick<VehicleBody, "height">): number {
  return Math.ceil(body.height);
}

export function canPlaceAt(isAir: IsAir, clearance: Clearance): boolean {
  // `0 - half` instead of `-half`, so a zero half-width asks 0 and not -0.
  for (let dx = 0 - clearance.halfX; dx <= clearance.halfX; dx++) {
    for (let dz = 0 - clearance.halfZ; dz <= clearance.halfZ; dz++) {
      for (let dy = 1; dy <= clearance.height; dy++) {
        if (!isAir(dx, dy, dz)) return false;
      }
    }
  }
  return true;
}

/**
 * The top liquid cell of the contiguous column above `startY`, or `startY` when
 * the cell above is dry (ADR 0051). It climbs at most `maxClimb` cells: a deeper
 * column returns `startY + maxClimb`, a submerged cell where placement fails
 * because the cells above it are water, not air.
 */
export function surfaceCellY(
  startY: number,
  isWaterAt: (y: number) => boolean,
  maxClimb: number = SPEC.placementWaterClimb,
): number {
  let y = startY;
  while (y - startY < maxClimb && isWaterAt(y + 1)) y++;
  return y;
}

export type PlacementLiquid = "water" | "lava";

/**
 * "top": a click on the top face places on the clicked block. A liquid surface
 * uses the clicked or adjacent cell and climbs to the top of its column.
 */
export type PlacementSurface = "top" | PlacementLiquid;

/** How a kind of vehicle is placed from its item (ADR 0050, ADR 0055). */
export interface PlacementRule {
  /** Tried in order; the first that matches gives the placement cell. */
  readonly surfaces: readonly PlacementSurface[];
  readonly clearance: Clearance;
}

function isPlacementLiquid(
  surface: PlacementSurface,
): surface is PlacementLiquid {
  return surface === "water" || surface === "lava";
}

export function liquidSurfaces(
  rule: PlacementRule,
): readonly PlacementLiquid[] {
  return rule.surfaces.filter(isPlacementLiquid);
}

export function landPlacement(
  body: Pick<VehicleBody, "height">,
  half: number,
): PlacementRule {
  return Object.freeze({
    surfaces: Object.freeze<PlacementSurface[]>(["top"]),
    clearance: Object.freeze({
      halfX: half,
      halfZ: half,
      height: clearanceHeight(body),
    }),
  });
}

/**
 * The cell the vehicle is placed on top of, or undefined when no surface
 * matches. Liquids accept any face but "top" only the top face, so a click on
 * the side of a shore with no liquid next to it never lifts a vehicle onto it.
 */
export function placementCell(
  rule: PlacementRule,
  clicked: Vec3,
  face: BlockFace,
  isLiquidAt: (at: Vec3, liquid: PlacementLiquid) => boolean,
  maxClimb: number = SPEC.placementWaterClimb,
): Vec3 | undefined {
  for (const surface of rule.surfaces) {
    const cell = cellOnSurface(surface, clicked, face, isLiquidAt, maxClimb);
    if (cell !== undefined) return cell;
  }
  return undefined;
}

function cellOnSurface(
  surface: PlacementSurface,
  clicked: Vec3,
  face: BlockFace,
  isLiquidAt: (at: Vec3, liquid: PlacementLiquid) => boolean,
  maxClimb: number,
): Vec3 | undefined {
  switch (surface) {
    case "top":
      return isTopFace(face) ? clicked : undefined;
    case "water":
    case "lava":
      return liquidSurfaceCell(
        clicked,
        face,
        (at) => isLiquidAt(at, surface),
        maxClimb,
      );
  }
}

function liquidSurfaceCell(
  clicked: Vec3,
  face: BlockFace,
  isWaterAt: (at: Vec3) => boolean,
  maxClimb: number,
): Vec3 | undefined {
  const next = anchorCell(cellOf(clicked), face);
  for (const cell of [clicked, next]) {
    if (!isWaterAt(cell)) continue;
    const { x, z } = cell;
    return {
      x,
      y: surfaceCellY(cell.y, (y) => isWaterAt({ x, y, z }), maxClimb),
      z,
    };
  }
  return undefined;
}
