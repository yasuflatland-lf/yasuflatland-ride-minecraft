import { type Cell, cellOf, sameCell } from "../shared/cells";
import { STAND_HAZARDS, type StandPolicy } from "../shared/standing";
import { add3, type Vec3 } from "../shared/vec";
import { WARP_SPEC } from "./spec";

function landingOffsets(): readonly Vec3[] {
  const { landingRadius, landingRises } = WARP_SPEC;
  const offsets: Vec3[] = [];
  for (let x = -landingRadius; x <= landingRadius; x++) {
    for (let z = -landingRadius; z <= landingRadius; z++) {
      for (const y of landingRises) {
        if (x !== 0 || z !== 0 || y !== 0) offsets.push({ x, y, z });
      }
    }
  }
  const distanceSquared = ({ x, y, z }: Vec3) => x * x + y * y + z * z;
  const ownColumn = ({ x, z }: Vec3) => Number(x === 0 && z === 0);
  return offsets.sort(
    (a, b) =>
      distanceSquared(a) - distanceSquared(b) ||
      ownColumn(b) - ownColumn(a) ||
      a.y - b.y ||
      a.x - b.x ||
      a.z - b.z,
  );
}

const LANDING_OFFSETS = landingOffsets();

export function landingCandidates(cell: Cell): readonly Cell[] {
  return LANDING_OFFSETS.map((offset) => cellOf(add3(cell, offset)));
}

export function chooseLanding(
  cell: Cell,
  isStandable: (feet: Cell) => boolean,
): Cell {
  return (
    landingCandidates(cell).find((feet) => isStandable(feet)) ??
    cellOf({
      ...cell,
      y: cell.y + 1,
    })
  );
}

export function betterLanding(
  current: Cell,
  cell: Cell,
  isStandable: (feet: Cell) => boolean,
): Cell | undefined {
  const chosen = chooseLanding(cell, isStandable);
  return sameCell(current, chosen) ? undefined : chosen;
}

export const WARP_LANDING_POLICY: StandPolicy = {
  allowPassableBody: true,
  hazards: STAND_HAZARDS,
  rejectDecorationFloor: false,
  requireSolidFloor: true,
};
