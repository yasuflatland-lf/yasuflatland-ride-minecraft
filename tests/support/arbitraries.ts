import * as fc from "fast-check";
import { type Cell, cellOf } from "../../src/domain/shared/cells";
import type { Facing4 } from "../../src/domain/shared/facing";
import type { Vec2, Vec3 } from "../../src/domain/shared/vec";

export const WORLD_EDGE = 30_000_000;
export const WORLD_Y = { min: -64, max: 319 };

export function blockCoordinate(span = WORLD_EDGE): fc.Arbitrary<number> {
  const edges =
    span === 0 ? fc.constant(0) : fc.constantFrom(-span, -1, 0, 1, span);
  return fc.oneof(
    { weight: 1, arbitrary: edges },
    { weight: 4, arbitrary: fc.integer({ min: -span, max: span }) },
  );
}

export const blockY = fc.oneof(
  { weight: 1, arbitrary: fc.constantFrom(WORLD_Y.min, WORLD_Y.max) },
  { weight: 4, arbitrary: fc.integer(WORLD_Y) },
);

export const feetY = fc.oneof(
  // fc.double samples float bit patterns, so most heights cluster near zero.
  fc.double({ ...WORLD_Y, noNaN: true }),
  fc
    .tuple(blockY, fc.integer({ min: 0, max: 999 }))
    .map(([y, fraction]) => y + fraction / 1000),
  fc
    .tuple(blockY, fc.double({ min: -0.02, max: 0.02, noNaN: true }))
    .map(([y, offset]) => y + offset),
  fc
    .tuple(blockY, fc.constantFrom(-0.01, 0, 0.01), fc.constantFrom(-1, 0, 1))
    .map(([y, offset, side]) => {
      const boundary = y + offset;
      // Scale the step at the final height so adding the row doesn't erase it.
      const step =
        2 ** Math.floor(Math.log2(Math.abs(boundary))) * Number.EPSILON;
      return boundary + side * (step || Number.MIN_VALUE);
    }),
);

// Small spans describe a cube around the origin. Wide spans use build heights.
export function cellIn(span = WORLD_EDGE): fc.Arbitrary<Cell> {
  const axis = blockCoordinate(span);
  return fc
    .record({ x: axis, y: span > WORLD_Y.max ? blockY : axis, z: axis })
    .map(cellOf);
}

export const cell = cellIn();
// A compact cube keeps independently sampled cells close enough to interact.
export const nearCell = cellIn(100);

export function coordinate(span = WORLD_EDGE): fc.Arbitrary<number> {
  if (span < 0.5) return fc.double({ min: -span, max: span, noNaN: true });
  const halves = fc
    .integer({ min: Math.ceil(-span - 0.5), max: Math.floor(span - 0.5) })
    .map((n) => n + 0.5);
  return fc.oneof(fc.constantFrom(-span, 0, span), halves, {
    weight: 4,
    arbitrary: fc.double({ min: -span, max: span, noNaN: true }),
  });
}

export function positionIn(span = WORLD_EDGE): fc.Arbitrary<Vec3> {
  const axis = coordinate(span);
  return fc.record({
    x: axis,
    y: span > WORLD_Y.max ? fc.double({ ...WORLD_Y, noNaN: true }) : axis,
    z: axis,
  });
}

export const position = positionIn();

export function point2In(span = WORLD_EDGE): fc.Arbitrary<Vec2> {
  const axis = coordinate(span);
  return fc.record({ x: axis, z: axis });
}

const turns = Array.from({ length: 17 }, (_, i) => (i - 8) * 90);
const boundaries = turns.flatMap((angle) => [
  angle - 1e-9,
  angle,
  angle + 1e-9,
]);

// Unwrapped degrees exercise both sides of each quarter-turn boundary.
export const yaw = fc.oneof(fc.constantFrom(-0, ...boundaries), {
  weight: 4,
  arbitrary: fc.double({ min: -1e6, max: 1e6, noNaN: true }),
});

export const normalizedYaw = fc.oneof(fc.constantFrom(-180, 180), {
  weight: 4,
  arbitrary: fc.double({ min: -180, max: 180, noNaN: true }),
});

export const quarterYaw = fc.constantFrom<Facing4>(0, 90, 180, 270);
