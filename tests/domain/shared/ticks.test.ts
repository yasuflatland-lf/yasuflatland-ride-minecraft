import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  seconds,
  TICKS_PER_SECOND,
  ticks,
} from "../../../src/domain/shared/ticks";

it("ticks accepts exactly the non-negative integers", async () => {
  await fc.assert(
    fc.property(fc.oneof(fc.double(), fc.nat()), (n) => {
      const valid = Number.isInteger(n) && n >= 0;
      if (valid) expect(ticks(n)).toBe(n);
      else expect(() => ticks(n)).toThrow(RangeError);
    }),
  );
});

const duration = fc.double({ min: 0, max: 100_000, noNaN: true });

it("seconds rounds to a non-negative integer within half a tick", async () => {
  await fc.assert(
    fc.property(duration, (s) => {
      const count = seconds(s);
      expect(Number.isInteger(count)).toBe(true);
      expect(count).toBeGreaterThanOrEqual(0);
      expect(Math.abs(count - s * 20)).toBeLessThanOrEqual(0.5);
    }),
  );
});

it("seconds is monotone", async () => {
  await fc.assert(
    fc.property(duration, duration, (a, b) => {
      if (a <= b) expect(seconds(a)).toBeLessThanOrEqual(seconds(b));
    }),
  );
});

it("seconds rejects durations of minus one tick or less", async () => {
  await fc.assert(
    fc.property(fc.double({ max: -0.05, noNaN: true }), (s) => {
      expect(() => seconds(s)).toThrow(RangeError);
    }),
  );
});

it("seconds converts one second and half a second to ticks", () => {
  expect(seconds(1)).toBe(TICKS_PER_SECOND);
  expect(seconds(0.5)).toBe(10);
});
