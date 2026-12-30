import * as fc from "fast-check";
import { assert, expect, it } from "vitest";
import {
  type ClearedBox,
  dropsFrom,
  isExpired,
  joined,
} from "../../../src/domain/shared/clearedBox";

const box: ClearedBox = {
  dimensionId: "overworld",
  min: { x: -3, y: 12, z: 5 },
  max: { x: 1, y: 14, z: 11 },
  tick: 20,
};

const offset = fc.integer({ min: -20, max: 20 }).map((n) => n / 4);

it("accepts only nearby drops in the same dimension on the clear tick or the next", () => {
  fc.assert(
    fc.property(
      offset,
      offset,
      offset,
      fc.integer({ min: -2, max: 3 }),
      fc.boolean(),
      (x, y, z, delay, same) => {
        const at = { x: -1 + x, y: 13 + y, z: 8 + z };
        const dimensionId = same ? box.dimensionId : "nether";
        const near = Math.abs(x) <= 3 && Math.abs(y) <= 2 && Math.abs(z) <= 4;
        expect(
          dropsFrom(box, { dimensionId, at, tick: box.tick + delay }),
        ).toBe(same && near && (delay === 0 || delay === 1));
      },
    ),
  );
});

it.each(["x", "y", "z"] as const)(
  "includes both margin edges on %s at both ends of the window",
  (axis) => {
    for (const delay of [0, 1]) {
      const spawn = { dimensionId: box.dimensionId, tick: box.tick + delay };
      for (const edge of [box.min[axis] - 1, box.max[axis] + 1]) {
        expect(
          dropsFrom(box, { ...spawn, at: { ...box.min, [axis]: edge } }),
        ).toBe(true);
      }
      for (const outside of [box.min[axis] - 1.01, box.max[axis] + 1.01]) {
        expect(
          dropsFrom(box, { ...spawn, at: { ...box.min, [axis]: outside } }),
        ).toBe(false);
      }
    }
  },
);

it("expires only after the last eligible tick", () => {
  fc.assert(
    fc.property(fc.integer(), (delay) => {
      for (const dt of [-1, 0, 1, 2, delay]) {
        const tick = box.tick + dt;
        expect(isExpired(box, tick)).toBe(dt > 1);
        expect(
          dropsFrom(box, { dimensionId: box.dimensionId, at: box.min, tick }),
        ).toBe(dt >= 0 && !isExpired(box, tick));
      }
    }),
  );
});

it("joins touching or overlapping heights without changing which drops match", async () => {
  const height = fc.integer({ min: 1, max: 40 });
  await fc.assert(
    fc.property(
      height,
      height,
      fc.nat(40),
      offset,
      offset,
      offset,
      fc.integer({ min: -1, max: 2 }),
      (h, k, start, x, y, z, delay) => {
        const low = box.min.y + Math.min(start, h);
        const a = { ...box, max: { ...box.max, y: box.min.y + h } };
        const b = {
          ...box,
          min: { ...box.min, y: low },
          max: { ...box.max, y: low + k },
        };
        for (const union of [joined(a, b), joined(b, a)]) {
          assert.isDefined(union);
          for (const edge of [a.min.y, a.max.y, b.min.y, b.max.y]) {
            const spawn = {
              dimensionId: box.dimensionId,
              tick: box.tick + delay,
              at: { x: x - 1, y: edge + y, z: z + 8 },
            };
            expect(dropsFrom(union, spawn)).toBe(
              dropsFrom(a, spawn) || dropsFrom(b, spawn),
            );
          }
        }
      },
    ),
  );
});

it("keeps different ticks, dimensions, column extents and separated heights apart", () => {
  for (const next of [
    { ...box, tick: box.tick + 1 },
    { ...box, dimensionId: "nether" },
    { ...box, min: { ...box.min, x: -2 } },
    { ...box, max: { ...box.max, x: 2 } },
    { ...box, min: { ...box.min, z: 6 } },
    { ...box, max: { ...box.max, z: 12 } },
    { ...box, min: { ...box.min, y: 15 }, max: { ...box.max, y: 16 } },
  ]) {
    expect(joined(box, next)).toBeUndefined();
    expect(joined(next, box)).toBeUndefined();
  }
});
