import { touchTolerance } from "../shared/tolerance";
import {
  forward,
  localPoint,
  rightOf,
  type Vec2,
  type Vec3,
} from "../shared/vec";
import type { CutColumn } from "./cut";

/** Blocks along the vehicle's forward axis from its center, where `near` may be negative (behind the center), and the half width across it. */
export interface CutRect {
  readonly near: number;
  readonly far: number;
  readonly halfWidth: number;
}

export function rectCells(
  location: Vec3,
  yaw: number,
  rect: CutRect,
): { x: number; z: number }[] {
  const f = forward(yaw);
  const r = rightOf(f);
  const corners = [
    localPoint(location, f, rect.near, -rect.halfWidth),
    localPoint(location, f, rect.near, rect.halfWidth),
    localPoint(location, f, rect.far, -rect.halfWidth),
    localPoint(location, f, rect.far, rect.halfWidth),
  ];
  const xs = corners.map((p) => p.x);
  const zs = corners.map((p) => p.z);
  const epsilon = touchTolerance(location);
  // A unit cell's half extent projected on the rectangle's forward and side axes.
  const forwardRadius = (Math.abs(f.x) + Math.abs(f.z)) / 2;
  const sideRadius = (Math.abs(r.x) + Math.abs(r.z)) / 2;
  const cells: { x: number; z: number }[] = [];
  // Include the cell on either side of an integer boundary: touching counts (ADR 0136).
  const lastX = Math.floor(Math.max(...xs) + epsilon);
  const lastZ = Math.floor(Math.max(...zs) + epsilon);
  for (let x = Math.ceil(Math.min(...xs) - epsilon) - 1; x <= lastX; x++)
    for (let z = Math.ceil(Math.min(...zs) - epsilon) - 1; z <= lastZ; z++) {
      const dx = x + 0.5 - location.x;
      const dz = z + 0.5 - location.z;
      const ahead = dx * f.x + dz * f.z;
      const side = dx * r.x + dz * r.z;
      if (
        ahead + forwardRadius < rect.near - epsilon ||
        ahead - forwardRadius > rect.far + epsilon ||
        side + sideRadius < -rect.halfWidth - epsilon ||
        side - sideRadius > rect.halfWidth + epsilon
      )
        continue;
      cells.push({ x, z });
    }
  return cells;
}

/** Times when the center is inside each cell's open slab grown by half. */
function sweptAxis(center: number, delta: number, half: number) {
  const first = Math.floor(center - half + Math.min(0, delta));
  const end = center + half + Math.max(0, delta);
  const spans = [];
  for (let cell = first; cell < end; cell++) {
    if (delta === 0) {
      spans.push({ cell, enter: 0, exit: 1 });
      continue;
    }
    const a = (cell - (center + half)) / delta;
    const b = (cell + 1 - (center - half)) / delta;
    spans.push({
      cell,
      enter: Math.max(0, Math.min(a, b)),
      exit: Math.min(1, Math.max(a, b)),
    });
  }
  return spans;
}

export function sweptBoxCells(
  location: Vec3,
  move: Vec2,
  half: number,
): { x: number; z: number }[] {
  const epsilon = touchTolerance(location);
  const dx = move.x + Math.sign(move.x) * epsilon;
  const dz = move.z + Math.sign(move.z) * epsilon;
  const xs = sweptAxis(location.x, dx, half);
  const zs = sweptAxis(location.z, dz, half);
  const cells = [];
  for (const x of xs)
    for (const z of zs)
      if (Math.max(x.enter, z.enter) < Math.min(x.exit, z.exit))
        cells.push({ x: x.cell, z: z.cell });
  return cells;
}

export function boxColumns(
  location: Vec3,
  yaw: number,
  rect: CutRect,
  bottom: number,
  height: number,
): CutColumn[] {
  return rectCells(location, yaw, rect).map((cell) => ({
    ...cell,
    bottom,
    height,
  }));
}
