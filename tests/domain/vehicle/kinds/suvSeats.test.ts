import fc from "fast-check";
import { expect, it } from "vitest";
import { SUV_PROFILE } from "../../../../src/domain/vehicle/kinds/suv/profile";
import {
  SUV_SEATS,
  type SuvSeatLayout,
  seatPlaceOf,
} from "../../../../src/domain/vehicle/kinds/suv/seats";

const places = SUV_SEATS.places;

it("keeps the four SUV seat places in boarding order", () => {
  expect(places).toEqual([
    { x: -0.463, z: -0.089 },
    { x: 0.463, z: -0.089 },
    { x: -0.463, z: -0.974 },
    { x: 0.463, z: -0.974 },
  ]);
  expect(Object.isFrozen(places)).toBe(true);
  expect(SUV_PROFILE.seats.positions).toHaveLength(4);
  expect(SUV_PROFILE.seats.positions).toEqual(places);
});

it("keeps each row left-right symmetric with the rear row behind the front row", () => {
  const rows = [
    { left: places[0], right: places[1] },
    { left: places[2], right: places[3] },
  ];
  for (const { left, right } of rows) {
    expect(left.x).toBe(-right.x);
    expect(left.z).toBe(right.z);
  }
  expect(places[2].z).toBeLessThan(places[0].z);
});

it("returns the supplied layout's place for each in-range seat", () => {
  const layout: SuvSeatLayout = {
    places: [
      { x: 10, z: 20 },
      { x: 11, z: 21 },
      { x: 12, z: 22 },
      { x: 13, z: 23 },
    ],
  };
  fc.assert(
    fc.property(fc.constantFrom(0, 1, 2, 3), (seat) => {
      expect(seatPlaceOf(layout, seat)).toBe(layout.places[seat]);
    }),
  );
});

it("rejects out-of-range, half-step, and non-finite seat indices", () => {
  fc.assert(
    fc.property(
      fc.oneof(
        fc.integer({ min: -10, max: -1 }),
        fc.integer({ min: 4, max: 10 }),
        fc.integer(),
        fc.integer({ min: 0, max: 3 }).map((seat) => seat + 0.5),
        fc.constantFrom(
          Number.NaN,
          Number.POSITIVE_INFINITY,
          Number.NEGATIVE_INFINITY,
        ),
      ),
      (seat) => {
        const inRange = Number.isInteger(seat) && seat >= 0 && seat <= 3;
        expect(seatPlaceOf(SUV_SEATS, seat)).toBe(
          inRange ? places[seat] : undefined,
        );
      },
    ),
  );
  expect(seatPlaceOf(SUV_SEATS, -0)).toBe(places[0]);
});
