import * as fc from "fast-check";
import { expect, it } from "vitest";
import { sizeOf } from "../../../src/domain/build/box";
import {
  centeredBox,
  turnedFront,
  worldFront,
} from "../../../src/domain/build/clipboard/centered";
import { centeredPlacement } from "../../../src/domain/build/clipboard/placement";
import {
  FACINGS,
  facingVector,
  oppositeFacing,
  rightOf,
  turnBetween,
} from "../../../src/domain/build/rotation/facing";
import { nextQuarterTurn } from "../../../src/domain/build/rotation/quarterTurn";
import { cellOf } from "../../../src/domain/shared/cells";

it("puts the spare column east and spare row north when looking north", () => {
  expect(
    centeredBox(
      cellOf({ x: 0, y: 10, z: 0 }),
      { x: 4, y: 3, z: 4 },
      "north",
      0,
    ),
  ).toEqual({ min: { x: -1, y: 11, z: -2 }, max: { x: 2, y: 13, z: 1 } });
});

it("lowers an odd footprint symmetrically", () => {
  expect(
    centeredBox(cellOf({ x: 5, y: 0, z: 5 }), { x: 3, y: 1, z: 5 }, "east", -2),
  ).toEqual({ min: { x: 4, y: -1, z: 3 }, max: { x: 6, y: -1, z: 7 } });
});

const side = fc.integer({ min: 1, max: 64 });
const coordinate = fc.integer({ min: -10000, max: 10000 });
it.each(FACINGS)(
  "centers the rotated footprint with even sides biased right and forward facing %s",
  async (facing) => {
    const forward = facingVector(facing);
    const right = rightOf(forward);
    await fc.assert(
      fc.property(
        fc.record({ x: coordinate, y: coordinate, z: coordinate }).map(cellOf),
        fc.record({ x: side, y: side, z: side }),
        fc.integer({ min: -64, max: 64 }),
        (center, size, lift) => {
          const box = centeredBox(center, size, facing, lift);
          expect(sizeOf(box)).toEqual(size);
          expect(box.min.y).toBe(center.y + 1 + lift);
          for (const axis of ["x", "z"] as const) {
            const below = center[axis] - box.min[axis];
            const above = box.max[axis] - center[axis];
            expect(Math.min(below, above)).toBeGreaterThanOrEqual(0);
            expect(above - below).toBe(
              size[axis] % 2 ? 0 : Math.sign(forward[axis] + right[axis]),
            );
          }
        },
      ),
    );
  },
);

it("faces the player without a manual turn for every copy and paste facing", () => {
  for (const f of FACINGS)
    for (const p of FACINGS)
      expect(worldFront(oppositeFacing(f), turnBetween(f, p))).toBe(
        oppositeFacing(p),
      );
});

it("freezes the placement and rejects fractional lifts", () => {
  expect(Object.isFrozen(centeredPlacement(0))).toBe(true);
  expect(() => centeredPlacement(0.5)).toThrow(RangeError);
});

it("turns the building clockwise for every front and locked facing", () => {
  for (const f of FACINGS)
    for (const p of FACINGS)
      expect(turnBetween(oppositeFacing(turnedFront(f)), p)).toBe(
        nextQuarterTurn(turnBetween(oppositeFacing(f), p)),
      );
});
