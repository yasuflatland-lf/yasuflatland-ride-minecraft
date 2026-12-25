import { type CellBox, cellBox } from "../../../domain/build/box";
import { BUILD_SPEC } from "../../../domain/build/spec";
import { type Cell, cellOf } from "../../../domain/shared/cells";
import { buildId } from "../identifiers";

const STRUCTURE_PURPOSE = "box";

export function structureIdentifier(ownerId: string, counter: number): string {
  // Fixed-width UTF-16 encoding preserves arbitrary player IDs without collisions.
  let encoded = "";
  for (let i = 0; i < ownerId.length; i++) {
    encoded += ownerId.charCodeAt(i).toString(16).padStart(4, "0");
  }
  return buildId(`${STRUCTURE_PURPOSE}_${encoded}_${counter}`);
}

export function isStructureTooLarge(box: CellBox): boolean {
  const limit = BUILD_SPEC.structureAxisLimit;
  return (Object.keys(limit) as (keyof typeof limit)[]).some(
    (axis) => box.max[axis] - box.min[axis] + 1 > limit[axis],
  );
}

/** The structure-relative location of `cell`, whose structure was saved from `box`. */
export function structureOffset(box: CellBox, cell: Cell): Cell {
  return cellOf({
    x: cell.x - box.min.x,
    y: cell.y - box.min.y,
    z: cell.z - box.min.z,
  });
}

export function* fillChunks(box: CellBox): Generator<CellBox> {
  const limit = BUILD_SPEC.fillCommandLimit;
  const dx = Math.min(limit, box.max.x - box.min.x + 1);
  const dy = Math.min(Math.floor(limit / dx), box.max.y - box.min.y + 1);
  const dz = Math.min(Math.floor(limit / (dx * dy)), box.max.z - box.min.z + 1);
  for (let x = box.min.x; x <= box.max.x; x += dx) {
    for (let y = box.min.y; y <= box.max.y; y += dy) {
      for (let z = box.min.z; z <= box.max.z; z += dz) {
        yield cellBox(
          cellOf({ x, y, z }),
          cellOf({
            x: Math.min(x + dx - 1, box.max.x),
            y: Math.min(y + dy - 1, box.max.y),
            z: Math.min(z + dz - 1, box.max.z),
          }),
        );
      }
    }
  }
}
