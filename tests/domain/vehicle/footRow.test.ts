import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  rowAboveFeet,
  rowHoldingFeet,
} from "../../../src/domain/vehicle/footRow";

const height = fc.double({ noNaN: true, noDefaultInfinity: true });
const slack = fc.double({ min: 0, max: 0.5, maxExcluded: true, noNaN: true });

it("bounds the adjusted feet between consecutive rows", async () => {
  await fc.assert(
    fc.property(height, slack, (y, s) => {
      const holding = rowHoldingFeet(y, s);
      const above = rowAboveFeet(y, s);
      expect(holding).toBeLessThanOrEqual(y + s);
      expect(y - s).toBeLessThanOrEqual(above);
      // Beyond the safe integer range, the adjacent row can round back to this one.
      if (holding + 1 === holding) expect(y + s).toBe(holding);
      else expect(y + s).toBeLessThan(holding + 1);
      if (above - 1 === above) expect(y - s).toBe(above);
      else expect(y - s).toBeGreaterThan(above - 1);
    }),
  );
});

it("uses floor and ceil with zero slack", async () => {
  await fc.assert(
    fc.property(height, (y) => {
      expect(rowHoldingFeet(y, 0)).toBe(Math.floor(y + 0));
      expect(rowAboveFeet(y, 0)).toBe(Math.ceil(y));
    }),
  );
});

it("selects the same integer row on either side within slack", async () => {
  // Binary fractions keep the offsets and slack exact even after adding the row.
  const unit = 2 ** -20;
  const withinSlack = fc.integer({ min: 1, max: 2 ** 19 - 1 }).chain((width) =>
    fc.integer({ min: 1 - width, max: width - 1 }).map((offset) => ({
      s: width * unit,
      d: offset * unit,
    })),
  );
  await fc.assert(
    fc.property(fc.integer(), withinSlack, (n, { s, d }) => {
      expect(rowHoldingFeet(n + d, s)).toBe(n);
      // Math.ceil can return -0 for row zero.
      expect(rowAboveFeet(n + d, s) + 0).toBe(n);
    }),
  );
});

it("never moves either row down as the feet rise", async () => {
  await fc.assert(
    fc.property(height, height, slack, (a, b, s) => {
      const lower = Math.min(a, b);
      const higher = Math.max(a, b);
      expect(rowHoldingFeet(lower, s)).toBeLessThanOrEqual(
        rowHoldingFeet(higher, s),
      );
      expect(rowAboveFeet(lower, s)).toBeLessThanOrEqual(
        rowAboveFeet(higher, s),
      );
    }),
  );
});
