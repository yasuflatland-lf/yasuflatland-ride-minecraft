import * as fc from "fast-check";
import { expect, it } from "vitest";
import { parkPose } from "../../../../../src/domain/vehicle/kinds/camper/parkPose";
import { blockY, feetY, yaw } from "../../../../support/arbitraries";

const parkingHeights = fc.oneof(
  feetY,
  blockY.map((n) => n + 0.85),
  fc
    .tuple(blockY, fc.integer({ min: -20, max: 20 }))
    .map(([n, offset]) => n + 0.85 + offset / 1000),
  fc.double({ min: -0.15, max: 0, maxExcluded: true, noNaN: true }),
);

it("keeps the original parking height on both sides of the low ground threshold", async () => {
  await fc.assert(
    fc.property(parkingHeights, yaw, (y, angle) => {
      const expected =
        y >= Math.floor(y) + 0.85 ? Math.ceil(y) + 0 : Math.floor(y + 0.01);
      expect(parkPose({ x: 0, y, z: 0 }, angle).y).toBe(expected);
    }),
  );
});
