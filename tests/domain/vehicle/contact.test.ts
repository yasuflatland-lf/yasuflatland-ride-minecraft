import fc from "fast-check";
import { expect, it } from "vitest";
import { forward, localOffset } from "../../../src/domain/shared/vec";
import {
  bodyLocalOf,
  withinContactHeight,
} from "../../../src/domain/vehicle/contact";
import { SPEC } from "../../../src/domain/vehicle/spec";

const distance = fc.double({ min: -10, max: 10, noNaN: true });

it("keeps signed ahead and right distances when offset and heading rotate together", () => {
  fc.assert(
    fc.property(
      distance,
      distance,
      distance,
      fc.integer({ min: -180, max: 180 }),
      (ahead, side, y, yaw) => {
        const f = forward(yaw);
        const local = bodyLocalOf({ ...localOffset(f, ahead, side), y }, f);
        expect(local.ahead).toBeCloseTo(ahead, 10);
        expect(local.side).toBeCloseTo(side, 10);
      },
    ),
  );
});

it("includes both contact height bounds and rejects offsets beyond them", () => {
  const { ramMinDy: min, ramMaxDy: max } = SPEC;
  fc.assert(
    fc.property(
      fc.double({ min, max, noNaN: true }),
      fc.integer({ min: 1, max: 100 }),
      (dy, gap) => {
        expect(withinContactHeight(dy)).toBe(true);
        expect(withinContactHeight(min - gap)).toBe(false);
        expect(withinContactHeight(max + gap)).toBe(false);
      },
    ),
  );
  expect(withinContactHeight(min)).toBe(true);
  expect(withinContactHeight(max)).toBe(true);
});
