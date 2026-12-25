import * as fc from "fast-check";
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  type Cell,
  cellCenter,
  cellKey,
  cellOf,
  cellsOverlap,
  offsetToCellCenter,
  parseCell,
  sameCell,
} from "../../../src/domain/shared/cells";
import type { Vec3 } from "../../../src/domain/shared/vec";

import { sameLocalCell } from "../../../src/domain/vehicle/kinds/camper/furniture";

const cell = fc
  .record({ x: fc.integer(), y: fc.integer(), z: fc.integer() })
  .map(cellOf);

it("requires explicit conversion from a world position to a cell", () => {
  expectTypeOf<Vec3>().not.toExtend<Cell>();
});

describe("parseCell", () => {
  it("preserves safe integer coordinates", async () => {
    const coordinate = fc.maxSafeInteger();
    await fc.assert(
      fc.property(
        fc.record({ x: coordinate, y: coordinate, z: coordinate }),
        (c) => {
          expect(parseCell({ ...c, extra: true })).toEqual(c);
        },
      ),
    );
  });

  it("rejects an invalid coordinate on any axis", async () => {
    const invalidCoordinate = fc.oneof(
      fc.integer().map((n) => n + 0.5),
      fc.integer().map(String),
      fc.constantFrom(undefined, null, NaN, Infinity, -Infinity),
      fc.constantFrom(Number.MAX_SAFE_INTEGER + 1, Number.MIN_SAFE_INTEGER - 1),
    );
    await fc.assert(
      fc.property(
        cell,
        fc.constantFrom("x", "y", "z"),
        invalidCoordinate,
        (c, axis, value) => {
          expect(parseCell({ ...c, [axis]: value })).toBeUndefined();
        },
      ),
    );
  });

  it("rejects values without coordinates", () => {
    for (const raw of [undefined, null, 1, "{}", [], {}]) {
      expect(parseCell(raw)).toBeUndefined();
    }
  });
});

it("compares integer cells reflexively and symmetrically by their keys", async () => {
  await fc.assert(
    fc.property(cell, cell, (a, b) => {
      expect(sameCell(a, b)).toBe(cellKey(a) === cellKey(b));
      expect(sameCell(a, a)).toBe(true);
      expect(sameCell(a, b)).toBe(sameCell(b, a));
      for (const axis of ["x", "y", "z"] as const) {
        const other = { ...a, [axis]: b[axis] };
        expect(sameCell(a, other)).toBe(cellKey(a) === cellKey(other));
      }
    }),
  );
});

it("centers a cell at the requested height within the same block", async () => {
  const height = fc.integer({ min: 0, max: 65535 }).map((n) => n / 65536);
  await fc.assert(
    fc.property(cell, height, (c, dy) => {
      expect(cellCenter(c, dy)).toEqual({
        x: c.x + 0.5,
        y: c.y + dy,
        z: c.z + 0.5,
      });
      expect(cellOf(cellCenter(c, dy))).toEqual(c);
      expect(cellCenter(c)).toEqual(cellCenter(c, 0));
    }),
  );
});

it("offsets a position to the cell midpoint on all three axes", async () => {
  const coordinate = fc.double({ min: -1e6, max: 1e6, noNaN: true });
  const from = fc.record({ x: coordinate, y: coordinate, z: coordinate });
  const index = fc.integer({ min: -1e6, max: 1e6 });
  await fc.assert(
    fc.property(
      from,
      fc.record({ x: index, y: index, z: index }).map(cellOf),
      (p, c) => {
        const offset = offsetToCellCenter(p, c);
        const target = cellCenter(c, 0.5);
        for (const axis of ["x", "y", "z"] as const) {
          expect(
            Math.abs(p[axis] + offset[axis] - target[axis]),
          ).toBeLessThanOrEqual(1e-9);
        }
      },
    ),
  );
});

describe("cellKey", () => {
  it("has equal keys exactly when integer cells have equal coordinates", async () => {
    await fc.assert(
      fc.property(cell, cell, (a, b) => {
        expect(cellKey(a) === cellKey(b)).toBe(
          a.x === b.x && a.y === b.y && a.z === b.z,
        );
        expect(cellKey(a)).toBe(cellKey({ ...a }));
      }),
    );
  });

  it("round-trips integer coordinates through the saved key", async () => {
    await fc.assert(
      fc.property(cell, (c) => {
        expect(cellKey(c).split(",").map(Number)).toEqual([c.x, c.y, c.z]);
      }),
    );
  });

  it("preserves the saved comma-separated format", () => {
    expect(cellKey(cellOf({ x: -3, y: 64, z: 0 }))).toBe("-3,64,0");
  });
});

describe("cellOf", () => {
  const coordinate = fc.double({ noNaN: true, noDefaultInfinity: true });
  const position = fc.record({ x: coordinate, y: coordinate, z: coordinate });

  it("floors every axis and is idempotent", async () => {
    await fc.assert(
      fc.property(
        position,
        fc.double({ min: -1, max: 0, minExcluded: true, noNaN: true }),
        (v, n) => {
          for (const input of [
            v,
            { x: -0, y: -0, z: -0 },
            { x: n, y: 0, z: n },
          ]) {
            const c = cellOf(input);
            for (const axis of ["x", "y", "z"] as const) {
              expect(Object.is(c[axis], -0)).toBe(false);
              expect(c[axis] === Math.floor(input[axis])).toBe(true);
            }
            expect(Object.values(c).every(Number.isInteger)).toBe(true);
            expect(cellOf(c)).toEqual(c);
          }
        },
      ),
    );
  });

  it("rounds negative fractional coordinates down, not toward zero", async () => {
    const negative = fc.integer({ min: -3e7, max: -1 });
    await fc.assert(
      fc.property(fc.record({ x: negative, y: negative, z: negative }), (c) => {
        expect(cellOf({ x: c.x + 0.5, y: c.y + 0.5, z: c.z + 0.5 })).toEqual(c);
      }),
    );
  });
});

it("compares camper room cells by x, z and layer", () => {
  const c = { x: -1, z: 2, layer: 1 };
  expect(sameLocalCell(c, { ...c })).toBe(true);
  for (const axis of ["x", "z", "layer"] as const) {
    expect(sameLocalCell(c, { ...c, [axis]: c[axis] + 1 })).toBe(false);
  }
});

it("detects a shared cell key in either order", async () => {
  await fc.assert(
    fc.property(
      fc.array(cell),
      fc.array(cell),
      fc.array(cell),
      (left, right, common) => {
        const a = [...left, ...common];
        const b = [...right, ...common.map(cellOf)];
        const keys = b.map(cellKey);
        const expected = a.some((c) => keys.includes(cellKey(c)));
        expect(cellsOverlap(a, b)).toBe(expected);
        expect(cellsOverlap(b, a)).toBe(expected);
      },
    ),
  );
});
