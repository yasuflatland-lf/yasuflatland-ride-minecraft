import * as fc from "fast-check";
import { expect, it } from "vitest";
import { cellBox } from "../../../../src/domain/build/box";
import { cubePlacement } from "../../../../src/domain/build/volume/cube";
import { volumeSize } from "../../../../src/domain/build/volume/size";
import { cellOf } from "../../../../src/domain/shared/cells";
import { cellIn } from "../../../support/arbitraries";

it("reports positive dimensions whose product counts every filled cuboid cell", async () => {
  // The test enumerates the full cuboid between independent corners.
  const corner = cellIn(10);
  await fc.assert(
    fc.property(
      corner,
      corner,
      fc.integer({ min: 1, max: 20 }),
      (a, b, height) => {
        const base = cellBox(cellOf(a), cellOf({ ...b, y: a.y }));
        const size = volumeSize(base, height);
        expect(size.x).toBeGreaterThanOrEqual(1);
        expect(size.y).toBeGreaterThanOrEqual(1);
        expect(size.z).toBeGreaterThanOrEqual(1);
        expect(size.x * size.y * size.z).toBe(
          [...cubePlacement.cells({ base, height, kind: "cube" }, "fill")]
            .length,
        );
      },
    ),
  );
});
