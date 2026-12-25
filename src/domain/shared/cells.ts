// Integer block cells and their saved coordinate keys.
import type { Brand } from "./ids";
import type { Vec3 } from "./vec";

/** Block cell, as integer coordinates. */
export type Cell = Brand<Vec3, "Cell">;

export type ProtectedSpace = "vehicle" | "camp";
export const VEHICLE_SPACE_ONLY: readonly ProtectedSpace[] = Object.freeze([
  "vehicle",
]);

export function parseCell(raw: unknown): Cell | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const { x, y, z } = raw as Vec3;
  if (
    !Number.isSafeInteger(x) ||
    !Number.isSafeInteger(y) ||
    !Number.isSafeInteger(z)
  )
    return undefined;
  return { x, y, z } as Cell;
}

export function cellOf(v: Vec3): Cell {
  return {
    x: Math.floor(v.x) + 0,
    y: Math.floor(v.y) + 0,
    z: Math.floor(v.z) + 0,
  } as Cell;
}

export const cellKey = (c: Cell): string => `${c.x},${c.y},${c.z}`;

export function sameCell(a: Cell, b: Cell): boolean {
  return a.x === b.x && a.y === b.y && a.z === b.z;
}

/** The horizontal midpoint, dy above the cell floor. */
export function cellCenter(c: Cell, dy = 0): Vec3 {
  return { x: c.x + 0.5, y: c.y + dy, z: c.z + 0.5 };
}

export function offsetToCellCenter(from: Vec3, cell: Cell): Vec3 {
  const center = cellCenter(cell, 0.5);
  return { x: center.x - from.x, y: center.y - from.y, z: center.z - from.z };
}

export function cellsOverlap(
  cells: readonly Cell[],
  occupied: readonly Cell[],
): boolean {
  const keys = new Set(occupied.map(cellKey));
  return cells.some((cell) => keys.has(cellKey(cell)));
}
