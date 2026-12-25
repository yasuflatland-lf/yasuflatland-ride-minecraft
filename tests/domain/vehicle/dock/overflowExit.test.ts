import * as fc from "fast-check";
import { expect, it } from "vitest";
import { type Cell, cellOf } from "../../../../src/domain/shared/cells";
import { searchExitCell } from "../../../../src/domain/shared/exitSearch";
import { overflowExitCell } from "../../../../src/domain/vehicle/dock/overflowExit";
import { blockCoordinate } from "../../../support/arbitraries";

// The exit search ring must intersect independently generated standing boxes.
const near = blockCoordinate(10).map((n) => n / 2);
const point = fc.record({ x: near, y: near, z: near });
const size = fc.integer({ min: 1, max: 10 }).map((n) => n / 2);
const box = fc.tuple(point, size, size, size).map(([min, dx, dy, dz]) => ({
  min,
  max: { x: min.x + dx, y: min.y + dy, z: min.z + dz },
}));
const departure = fc.record({
  boxes: fc.array(box, { maxLength: 6 }),
  exit: fc.record({
    origin: point.map((at) => ({ ...at, yaw: 90 })),
    search: fc.record({ radius: fc.nat(3), up: fc.nat(2), down: fc.nat(3) }),
  }),
});

it("follows the exit ring while excluding whole standing box columns", async () => {
  await fc.assert(
    fc.property(departure, fc.func(fc.boolean()), (out, isSafe) => {
      const { origin, search } = out.exit;
      const outside = ({ x, z }: Cell) =>
        out.boxes.every(
          ({ min, max }) =>
            x + 0.5 < min.x ||
            x + 0.5 >= max.x ||
            z + 0.5 < min.z ||
            z + 0.5 >= max.z,
        );
      const result = overflowExitCell(out, isSafe);
      expect(result).toEqual(
        searchExitCell(cellOf(origin), (c) => !outside(c), search, isSafe),
      );
      if (result) expect(outside(result)).toBe(true);
    }),
  );
});

it("returns no cell without an exit or when every candidate is unsafe", async () => {
  await fc.assert(
    fc.property(departure, (out) => {
      expect(
        overflowExitCell({ boxes: out.boxes }, () => true),
      ).toBeUndefined();
      expect(overflowExitCell(out, () => false)).toBeUndefined();
    }),
  );
});
