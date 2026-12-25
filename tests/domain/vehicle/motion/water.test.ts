import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Ticks, ticks } from "../../../../src/domain/shared/ticks";
import { SUV_SPEC } from "../../../../src/domain/vehicle/kinds/suv/spec";
import { MOTION } from "../../../../src/domain/vehicle/motion/constants";
import {
  floatsOnSurface,
  surfacePolicy,
  waterBelowAt,
  waterDepthAt,
} from "../../../../src/domain/vehicle/motion/water";
import { feetY } from "../../../support/arbitraries";
import { testSubmergePolicy } from "../../../support/transforming";

it("only the surface policy floats on water", () => {
  const surface = surfacePolicy(ticks(45));
  expect(floatsOnSurface(surface)).toBe(true);
  expect(floatsOnSurface(testSubmergePolicy())).toBe(false);
  expect(Object.isFrozen(surface)).toBe(true);
  expect(Object.isFrozen(testSubmergePolicy())).toBe(true);
});

it.each([0, -1, 1.5])("rejects a wet takeoff limit of %s", (limit) => {
  expect(() => surfacePolicy(limit as Ticks)).toThrow(RangeError);
});

it("keeps any positive integer wet takeoff limit", async () => {
  await fc.assert(
    fc.property(fc.integer({ min: 1 }), (limit) => {
      expect(surfacePolicy(ticks(limit)).wetTakeoffLimit).toBe(limit);
    }),
  );
});

const fractionalFeet = fc.double({
  min: -256,
  max: 256,
  noNaN: true,
  noDefaultInfinity: true,
});

const nearInteger = fc
  .tuple(
    fc.integer({ min: -256, max: 256 }),
    fc.constantFrom(
      -1e-9,
      -1e-12,
      -Number.EPSILON,
      0,
      Number.EPSILON,
      1e-12,
      1e-9,
    ),
  )
  .map(([y, delta]) => y + delta);
const feet = fc.oneof(fractionalFeet, nearInteger);

describe("waterDepthAt", () => {
  it("probes the floored feet cell first, even just below a block top", async () => {
    await fc.assert(
      fc.property(fc.oneof(feetY, nearInteger), (y) => {
        const checked: number[] = [];
        depthFromCells(y, (row) => {
          checked.push(row);
          return false;
        });
        // The probe returns +0 even when the feet are at -0.
        expect(checked[0]).toBe(Math.floor(y) + 0);
      }),
    );
  });

  it("is zero when no cell is water", async () => {
    await fc.assert(
      fc.property(feet, (feetY) => {
        expect(depthFromCells(feetY, () => false)).toBe(0);
      }),
    );
  });

  it("is zero when feet on a full block's top are dry, without checking above them", async () => {
    await fc.assert(
      fc.property(fc.integer({ min: -256, max: 256 }), (feetY) => {
        const checked: number[] = [];
        expect(
          depthFromCells(feetY, (y) => {
            checked.push(y);
            return y !== feetY;
          }),
        ).toBe(0);
        expect(checked).toEqual([feetY]);
      }),
    );
  });

  it("measures water above a dry partial block the feet rest inside from the feet", async () => {
    const fraction = fc.double({
      min: 0.01,
      max: 0.99,
      noNaN: true,
      noDefaultInfinity: true,
    });
    await fc.assert(
      fc.property(
        fc.integer({ min: -256, max: 256 }),
        fraction,
        fc.integer({ min: 1, max: 10 }),
        (cell, top, cells) => {
          const feetY = cell + top;
          const depth = depthFromCells(
            feetY,
            (y) => y > cell && y <= cell + cells,
            undefined,
            (y) => y === cell,
          );
          const probedCells = Math.min(
            cells,
            Math.ceil(SUV_SPEC.carHeight) + 1,
          );
          expect(depth).toBeGreaterThan(0);
          expect(depth).toBeCloseTo(
            Math.min(cell + 1 + probedCells - feetY, SUV_SPEC.carHeight + 1),
          );
        },
      ),
    );
  });

  it("grows with the contiguous column and measures from fractional feet", async () => {
    await fc.assert(
      fc.property(feet, fc.integer({ min: 1, max: 10 }), (feetY, cells) => {
        const bottom = Math.floor(feetY);
        const depth = depthFromCells(feetY, (y) => y < bottom + cells);
        const probedCells = Math.min(cells, Math.ceil(SUV_SPEC.carHeight) + 1);
        expect(depth).toBeCloseTo(
          Math.min(bottom + probedCells - feetY, SUV_SPEC.carHeight + 1),
        );
        expect(depth).toBeGreaterThan(0);
        expect(depth).toBeLessThanOrEqual(SUV_SPEC.carHeight + 1);
        const shorter = depthFromCells(feetY, (y) => y < bottom + cells - 1);
        expect(depth).toBeGreaterThanOrEqual(shorter);
      }),
    );
  });

  it("stops at a gap even when water continues above it", async () => {
    await fc.assert(
      fc.property(feet, fc.integer({ min: 0, max: 2 }), (feetY, gap) => {
        const bottom = Math.floor(feetY);
        expect(depthFromCells(feetY, (y) => y !== bottom + gap)).toBeCloseTo(
          gap > 0 ? Math.min(bottom + gap - feetY, SUV_SPEC.carHeight + 1) : 0,
        );
      }),
    );
  });

  it("caps both the depth and the number of probes in deep water", async () => {
    await fc.assert(
      fc.property(feet, (feetY) => {
        const checked: number[] = [];
        const depth = depthFromCells(feetY, (y) => {
          checked.push(y);
          return true;
        });
        expect(depth).toBeGreaterThanOrEqual(0);
        expect(depth).toBeLessThanOrEqual(SUV_SPEC.carHeight + 1);
        // Adding zero turns the -0 that Math.floor(-0) probes into +0.
        expect(checked.map((y) => y + 0)).toEqual(
          Array.from(
            { length: Math.ceil(SUV_SPEC.carHeight) + 1 },
            (_, i) => Math.floor(feetY) + i,
          ),
        );
      }),
    );
  });

  it("measures arbitrary columns only to their first gap, including feet near cell boundaries", async () => {
    await fc.assert(
      fc.property(
        feet,
        fc.array(fc.boolean(), { minLength: 6, maxLength: 6 }),
        fc.double({ min: 0.1, max: 5, noNaN: true }),
        fc.boolean(),
        (feetY, column, maxHeight, supported) => {
          const feetCell = Math.floor(feetY);
          const start = column[0] ? 0 : 1;
          const run = column.slice(start);
          const gap = run.indexOf(false);
          const length = gap === -1 ? run.length : gap;
          const reachable = column[0] || (supported && feetY > feetCell);
          const counted = Math.min(length, Math.ceil(maxHeight) + 1);
          const expected =
            reachable && counted > 0
              ? Math.min(feetCell + start + counted - feetY, maxHeight + 1)
              : 0;
          const checked: number[] = [];
          const depth = depthFromCells(
            feetY,
            (y) => {
              checked.push(y);
              return column[y - feetCell] ?? false;
            },
            maxHeight,
            (y) => supported && y === feetCell,
          );
          expect(depth).toBe(expected);
          expect(
            depthFromCells(
              feetY,
              (y) =>
                y < feetCell + start + length &&
                (column[y - feetCell] ?? false),
              maxHeight,
              (y) => supported && y === feetCell,
            ),
          ).toBe(depth);
          // A dry feet cell is an extra probe before the run above a partial block.
          expect(checked.length).toBeLessThanOrEqual(
            Math.ceil(maxHeight) + 1 + (column[0] ? 0 : 1),
          );
          expect(checked.every((y) => y <= feetCell + start + length)).toBe(
            true,
          );
        },
      ),
    );
  });

  it("ignores any water above a dry non-solid feet cell", async () => {
    await fc.assert(
      fc.property(feet, fc.array(fc.boolean()), (y, above) => {
        expect(
          depthFromCells(y, (cell) => above[cell - Math.floor(y) - 1] ?? false),
        ).toBe(0);
      }),
    );
  });

  it("ignores only single thin flows over a solid floor", async () => {
    await fc.assert(
      fc.property(feet, (y) => {
        const bottom = Math.floor(y);
        for (let step = 1; step <= 7; step++) {
          for (const floor of [false, true]) {
            for (const above of [false, true]) {
              const wet = (cell: number) =>
                cell === bottom || (above && cell === bottom + 1);
              const solid = (cell: number) => floor && cell === bottom - 1;
              const depth = depthFromCells(y, wet, undefined, solid, (cell) =>
                cell === bottom ? step : undefined,
              );
              const thin = step >= MOTION.thinFlowFromStep && floor && !above;
              expect(depth === 0).toBe(thin);
              if (!thin)
                expect(depth).toBe(depthFromCells(y, wet, undefined, solid));
            }
          }
        }
      }),
    );
  });

  it("never needs the floor below without a flow probe", async () => {
    await fc.assert(
      fc.property(
        feet,
        fc.array(fc.boolean()),
        fc.boolean(),
        (y, column, solidFeet) => {
          const bottom = Math.floor(y);
          const wet = (cell: number) => column[cell - bottom] ?? false;
          const depth = (solidBelow: boolean) =>
            depthFromCells(
              y,
              wet,
              undefined,
              (cell) =>
                (cell === bottom && solidFeet) ||
                (cell === bottom - 1 && solidBelow),
            );
          expect(depth(true)).toBe(depth(false));
        },
      ),
    );
  });

  it("counts the surface cell as full", () => {
    expect(depthFromCells(10.75, (y) => y === 10)).toBe(0.25);
  });
});

function depthFromCells(
  feetY: number,
  isWater: (y: number) => boolean,
  maxHeight: number = SUV_SPEC.carHeight,
  solid: (y: number) => boolean = () => false,
  flowStep?: (y: number) => number | undefined,
): number {
  return waterDepthAt(
    { x: 0, y: feetY, z: 0 },
    {
      waterAt: (o) => isWater(Math.floor(feetY + o.y)),
      solidAt: (o) => solid(Math.floor(feetY + o.y)),
      flowStepAt: flowStep && ((o) => flowStep(Math.floor(feetY + o.y))),
    },
    maxHeight,
  );
}

it("uses the requested maximum height for both the depth and probe cap", async () => {
  await fc.assert(
    fc.property(
      feet,
      fc.double({ min: 0.1, max: 10, noNaN: true }),
      (y, height) => {
        let probes = 0;
        const depth = depthFromCells(
          y,
          () => {
            probes++;
            return true;
          },
          height,
        );
        expect(probes).toBe(Math.ceil(height) + 1);
        expect(depth).toBe(Math.min(Math.floor(y) + probes - y, height + 1));
      },
    ),
  );
});

it("stops at a false cell above the feet", () => {
  expect(depthFromCells(64.25, (y) => y === 64)).toBe(0.75);
});

it("waterBelowAt queries exactly the cell 0.3 below the feet", async () => {
  await fc.assert(
    fc.property(feet, fc.boolean(), (y, wet) => {
      const checked: number[] = [];
      expect(
        waterBelowAt((o) => {
          expect(o).toEqual({ x: 0, y: -0.3, z: 0 });
          checked.push(Math.floor(y + o.y));
          return wet;
        }),
      ).toBe(wet);
      expect(checked).toEqual([Math.floor(y - 0.3)]);
    }),
  );
});

it("reports water below feet less than 0.3 above a water cell, independently of waterDepth", async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: -60, max: 300 }),
      // Exactly 0.3 is left out: y + 0.3 - 0.3 rounds below y for some y.
      fc
        .oneof(
          fc.double({ min: 0, max: 0.999, noNaN: true }),
          fc.constantFrom(0, 0.299, 0.301, 0.999),
        )
        .filter((fraction) => Math.abs(fraction - 0.3) > 1e-9),
      (y, fraction) => {
        const feetY = y + fraction;
        const waterAt = (o: { y: number }) => Math.floor(feetY + o.y) === y - 1;
        expect(depthFromCells(feetY, (cell) => cell === y - 1)).toBe(0);
        // Feet 0.3 or more above the water cell are airborne, not afloat.
        expect(waterBelowAt(waterAt)).toBe(fraction < 0.3);
      },
    ),
  );
});
