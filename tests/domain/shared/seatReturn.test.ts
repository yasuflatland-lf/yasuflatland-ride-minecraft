import * as fc from "fast-check";
import { expect, it } from "vitest";
import { asDimensionId } from "../../../src/domain/shared/ids";
import { staysNearGear } from "../../../src/domain/shared/seatReturn";
import { distance3, distanceSq } from "../../../src/domain/shared/vec";

const axis = fc.integer({ min: -16000, max: 16000 }).map((n) => n / 16);
const place = fc.record({
  dimension: fc
    .constantFrom("overworld", "nether", "the_end")
    .map(asDimensionId),
  at: fc.record({ x: axis, y: axis, z: axis }),
});
const reach = fc.oneof(
  fc.integer({ min: 0, max: 4000 }),
  fc.double({ min: 0, max: 4000, noNaN: true }),
);

it("requires a rider in the same dimension within the inclusive reach", async () => {
  await fc.assert(
    fc.property(
      place,
      fc.option(place, { nil: undefined }),
      reach,
      (gear, rider, radius) => {
        expect(staysNearGear(gear, rider, radius)).toBe(
          rider !== undefined &&
            gear.dimension === rider.dimension &&
            distanceSq(gear.at, rider.at) <= radius ** 2,
        );
        if (rider)
          expect(staysNearGear(gear, rider, distance3(gear.at, rider.at))).toBe(
            gear.dimension === rider.dimension,
          );
      },
    ),
  );
});
it("is symmetric and remains true as reach grows", async () => {
  await fc.assert(
    fc.property(place, place, reach, reach, (a, b, r, extra) => {
      const near = staysNearGear(a, b, r);
      expect(staysNearGear(b, a, r)).toBe(near);
      if (near) expect(staysNearGear(a, b, r + extra)).toBe(true);
    }),
  );
});
