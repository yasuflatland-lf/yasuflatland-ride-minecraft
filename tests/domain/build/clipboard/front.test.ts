import * as fc from "fast-check";
import { expect, it } from "vitest";
import { sizeOf } from "../../../../src/domain/build/box";
import {
  frontBox,
  turnedFront,
  worldFront,
} from "../../../../src/domain/build/clipboard/front";
import { frontPlacement } from "../../../../src/domain/build/clipboard/placement";
import {
  FACINGS,
  facingVector,
  oppositeFacing,
  rightOf,
  turnBetween,
} from "../../../../src/domain/build/rotation/facing";
import { nextQuarterTurn } from "../../../../src/domain/build/rotation/quarterTurn";
import { cellOf } from "../../../../src/domain/shared/cells";
import { asDimensionId } from "../../../../src/domain/shared/ids";
import { cell } from "../../../support/arbitraries";

const dimensionId = asDimensionId("overworld");

it.each([
  ["north", [3, 4, 5], 0, [9, 64, 4], [11, 67, 8]],
  ["north", [4, 1, 2], 0, [9, 64, 7], [12, 64, 8]],
  ["east", [5, 1, 4], 0, [12, 64, 9], [16, 64, 12]],
  ["south", [4, 1, 2], 3, [8, 67, 12], [11, 67, 13]],
  ["west", [2, 1, 4], -1, [7, 63, 8], [8, 63, 11]],
] as const)(
  "places facing %s with size %j and lift %i",
  (facing, [x, y, z], lift, min, max) => {
    const point = ([x, y, z]: readonly [number, number, number]) =>
      cellOf({ x, y, z });
    expect(
      frontBox(
        { dimensionId, cell: point([10, 64, 10]), facing },
        { x, y, z },
        lift,
      ),
    ).toEqual({ min: point(min), max: point(max) });
  },
);

const side = fc.integer({ min: 1, max: 64 });
it.each(FACINGS)("keeps the near edge and lateral bias facing %s", (facing) => {
  const forward = facingVector(facing);
  const right = rightOf(forward);
  fc.assert(
    fc.property(
      cell,
      side,
      fc.integer({ min: 1, max: 384 }),
      side,
      fc.integer({ min: -64, max: 64 }),
      (feet, x, y, z, lift) => {
        for (const size of [
          { x, y, z },
          { x: z, y, z: x },
        ]) {
          const box = frontBox(
            { dimensionId, cell: cellOf(feet), facing },
            size,
            lift,
          );
          expect(sizeOf(box)).toEqual(size);
          expect(box.min.y).toBe(feet.y + lift);
          const project = (axis: typeof forward) =>
            Math.min(
              ...[box.min, box.max].map(
                (p) => (p.x - feet.x) * axis.x + (p.z - feet.z) * axis.z,
              ),
            );
          expect(project(forward)).toBe(2);
          expect(-project(right) + 0).toBe(
            Math.floor(((right.x ? size.x : size.z) - 1) / 2),
          );
        }
      },
    ),
  );
});

it("faces the player without a manual turn for every copy and paste facing", () => {
  for (const f of FACINGS)
    for (const p of FACINGS)
      expect(worldFront(oppositeFacing(f), turnBetween(f, p))).toBe(
        oppositeFacing(p),
      );
});

it("freezes the placement and rejects fractional lifts", () => {
  expect(Object.isFrozen(frontPlacement(0))).toBe(true);
  expect(() => frontPlacement(0.5)).toThrow(RangeError);
});

it("turns the building clockwise for every front and locked facing", () => {
  for (const f of FACINGS)
    for (const p of FACINGS)
      expect(turnBetween(oppositeFacing(turnedFront(f)), p)).toBe(
        nextQuarterTurn(turnBetween(oppositeFacing(f), p)),
      );
});
