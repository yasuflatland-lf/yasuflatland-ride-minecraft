import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  type ClearedBox,
  dropsFrom,
  isExpired,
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
