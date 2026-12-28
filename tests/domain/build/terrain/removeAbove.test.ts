import * as fc from "fast-check";
import { expect, it } from "vitest";
import { AIR } from "../../../../src/domain/build/blockState";
import { cellBox } from "../../../../src/domain/build/box";
import { uniformPattern } from "../../../../src/domain/build/edit/pattern";
import { planShape } from "../../../../src/domain/build/edit/plan";
import { shapeOf } from "../../../../src/domain/build/shape/shape";
import { planRemoveAbove } from "../../../../src/domain/build/terrain/removeAbove";
import { cellOf } from "../../../../src/domain/shared/cells";

it("clears the same cells in the same order as filling the shape with air", () => {
  const coordinate = fc.integer({ min: -3, max: 3 });
  const corner = fc.record({ x: coordinate, y: coordinate, z: coordinate });
  fc.assert(
    fc.property(corner, corner, (a, b) => {
      const box = cellBox(cellOf(a), cellOf(b));
      const expected = planShape(
        shapeOf(box.min, box.max),
        "fill",
        uniformPattern(AIR),
      );
      expect([...planRemoveAbove(box)]).toStrictEqual([...expected]);
    }),
  );
});

it("yields nothing when there is no box above the floor", () => {
  expect([...planRemoveAbove(undefined)]).toEqual([]);
});
