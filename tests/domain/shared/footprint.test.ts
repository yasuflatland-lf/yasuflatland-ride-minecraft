import * as fc from "fast-check";
import { expect, it } from "vitest";
import { roofTentCeilingCells } from "../../../src/domain/camp/roofTent/ceiling";
import { cellKey, cellOf } from "../../../src/domain/shared/cells";
import {
  footprintColumns,
  rectFootprint,
  regularOctagonFootprint,
} from "../../../src/domain/shared/footprint";
import { forward, localOffset } from "../../../src/domain/shared/vec";
import { cell, quarterYaw, yaw } from "../../support/arbitraries";
import { roofTentCeilingCells as legacyCells } from "./fixtures/legacyRoofTentCeiling";

const origin = cell;
const extent = fc.double({ min: 0.1, max: 5, noNaN: true });
const shapes = fc.oneof(
  fc.tuple(extent, extent).map(([a, b]) => rectFootprint(a, b)),
  extent.map(regularOctagonFootprint),
);

it("rotates the same columns with the footprint at every quarter turn", async () => {
  const latticeOrigin = fc
    .tuple(cell, fc.constantFrom(0, 0.5))
    .map(([{ x, y, z }, offset]) => ({ x: x + offset, y, z: z + offset }));
  // At 4.999999999999996, rounding can change whether a column touches after rotation.
  // Pixel steps keep near misses clear of the touching tolerance.
  const pixelStep = fc.integer({ min: 2, max: 80 }).map((n) => n / 16);
  const halfStep = fc.integer({ min: 1, max: 10 }).map((n) => n / 2);
  const touchingShapes = fc.oneof(
    fc.tuple(pixelStep, pixelStep).map(([a, b]) => rectFootprint(a, b)),
    pixelStep.map(regularOctagonFootprint),
    fc.tuple(halfStep, halfStep).map(([a, b]) => rectFootprint(a, b)),
    halfStep.map(regularOctagonFootprint),
  );
  const corner = { x: 0, y: 0, z: 0 };
  const centre = { x: 0.5, y: 0, z: 0.5 };
  const rectangle = rectFootprint(0.5, 1.5);
  await fc.assert(
    fc.property(
      latticeOrigin,
      touchingShapes,
      quarterYaw,
      fc.integer({ min: -1, max: 3 }),
      (at, shape, angle, turns) => {
        const expected = footprintColumns(at, angle, shape, at.y).map(
          (cell) => {
            // Cell centres rotate on both lattices. Positive yaw turns +z toward -x.
            let x = cell.x + 0.5 - at.x;
            let z = cell.z + 0.5 - at.z;
            for (let i = 0; i < (turns + 4) % 4; i++) [x, z] = [-z, x];
            return cellKey(
              cellOf({ x: at.x + x - 0.5, y: cell.y, z: at.z + z - 0.5 }),
            );
          },
        );
        const actual = footprintColumns(at, angle + 90 * turns, shape, at.y);
        expect(new Set(actual.map(cellKey))).toEqual(new Set(expected));
      },
    ),
    {
      examples: [
        [centre, rectangle, 0, -1],
        [centre, rectangle, 0, 1],
        [centre, rectangle, 0, 2],
        [corner, rectangle, 0, -1],
        [corner, rectangle, 0, 1],
        [corner, rectangle, 0, 2],
      ],
    },
  );
});

it("preserves the original roof tent columns for both variants", async () => {
  await fc.assert(
    fc.property(origin, yaw, (at, angle) => {
      for (const variant of ["flat", "raised"] as const) {
        const actual = new Set(
          roofTentCeilingCells(at, angle, variant).map((cell) => cellKey(cell)),
        );
        const expected = new Set(
          legacyCells(at, angle, variant).map((cell) => cellKey(cellOf(cell))),
        );
        // Equivalent SAT calculations can round differently at a touching boundary.
        const delta =
          1e-9 + 32 * Number.EPSILON * Math.max(Math.abs(at.x), Math.abs(at.z));
        const nearby = [-delta, delta].flatMap((dx) =>
          [-delta, delta].map((dz) => ({ ...at, x: at.x + dx, z: at.z + dz })),
        );
        const legacyNearby = nearby.map(
          (point) =>
            new Set(
              legacyCells(point, angle, variant).map((cell) =>
                cellKey(cellOf(cell)),
              ),
            ),
        );
        for (const key of new Set([...actual, ...expected])) {
          if (actual.has(key) !== expected.has(key)) {
            expect(legacyNearby.some((cells) => cells.has(key))).toBe(true);
            expect(legacyNearby.some((cells) => !cells.has(key))).toBe(true);
          }
        }
      }
    }),
    { numRuns: 1000 },
  );
});

it("includes interior column centres and stays within the circumradius plus the square radius", async () => {
  await fc.assert(
    fc.property(
      origin,
      yaw,
      shapes,
      fc.integer({ min: -64, max: 320 }),
      (at, angle, shape, y) => {
        const columns = footprintColumns(at, angle, shape, y);
        const keys = new Set(columns.map((cell) => cellKey(cell)));
        const radius = Math.max(
          ...shape.corners.map((c) => Math.hypot(c.x, c.z)),
        );
        const f = forward(angle);
        const polygon = shape.corners.map((c) => localOffset(f, c.z, -c.x));
        for (
          let x = Math.floor(at.x - radius);
          x <= Math.ceil(at.x + radius);
          x++
        ) {
          for (
            let z = Math.floor(at.z - radius);
            z <= Math.ceil(at.z + radius);
            z++
          ) {
            const px = x + 0.5 - at.x;
            const pz = z + 0.5 - at.z;
            const inside = polygon.every((a, i) => {
              const b = polygon[(i + 1) % polygon.length];
              if (!b) throw new Error("Missing corner");
              return (b.x - a.x) * (pz - a.z) - (b.z - a.z) * (px - a.x) >= 0;
            });
            if (inside)
              expect(keys.has(cellKey(cellOf({ x, y, z })))).toBe(true);
          }
        }
        expect(keys.size).toBe(columns.length);
        for (const c of columns) {
          expect(c.y).toBe(y);
          expect(
            Math.hypot(c.x + 0.5 - at.x, c.z + 0.5 - at.z),
          ).toBeLessThanOrEqual(radius + Math.SQRT1_2 + 1e-12);
        }
      },
    ),
  );
});

it("constructs regular octagons with the requested apothem and circumradius", async () => {
  await fc.assert(
    fc.property(extent, (r) => {
      const corners = regularOctagonFootprint(r).corners;
      expect(corners).toHaveLength(8);
      for (const [i, a] of corners.entries()) {
        const b = corners[(i + 1) % corners.length];
        if (!b) throw new Error("Missing corner");
        expect(Math.hypot(a.x, a.z)).toBeCloseTo(r / Math.cos(Math.PI / 8), 12);
        expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeCloseTo(
          2 * r * Math.tan(Math.PI / 8),
          12,
        );
        expect(a.x * b.z - a.z * b.x).toBeGreaterThan(0);
      }
    }),
  );
});

it("includes columns touching an axis-aligned edge or corner", () => {
  const cells = footprintColumns(
    { x: 0, y: 0, z: 0 },
    0,
    rectFootprint(1, 1),
    5,
  );
  expect(cells).toHaveLength(16);
  expect(cells).toContainEqual({ x: -2, y: 5, z: -2 });
  expect(cells).toContainEqual({ x: 1, y: 5, z: 1 });
});

it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
  "rejects invalid half extents: %s",
  (value) => {
    expect(() => rectFootprint(value, 1)).toThrow(RangeError);
    expect(() => rectFootprint(1, value)).toThrow(RangeError);
    expect(() => regularOctagonFootprint(value)).toThrow(RangeError);
  },
);
