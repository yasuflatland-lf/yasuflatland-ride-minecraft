import fc from "fast-check";
import { expect, it } from "vitest";
import { SUV_PROFILE } from "../../../../src/domain/vehicle/kinds/suv/profile";
import {
  SUV_SEATS,
  seatPlaceOf,
} from "../../../../src/domain/vehicle/kinds/suv/seats";

it("keeps the four SUV seat places in boarding order", () => {
  expect(SUV_SEATS.places).toEqual([
    { x: -0.45625, z: 0.15 },
    { x: 0.45625, z: 0.15 },
    { x: -0.6125, z: -1.1125 },
    { x: 0.6125, z: -1.1125 },
  ]);
  expect(SUV_PROFILE.seats.positions).toEqual(SUV_SEATS.places);
  expect(Object.isFrozen(SUV_SEATS.places)).toBe(true);
});

const places = SUV_SEATS.places;

it("keeps the layout left-right symmetric with the rear row behind the front row", () => {
  fc.assert(
    fc.property(fc.constantFrom(0, 1), (row) => {
      const [left, right] = [places[row * 2], places[row * 2 + 1]];
      expect(left?.x).toBe(-(right?.x ?? Number.NaN));
      expect(left?.z).toBe(right?.z);
      if (row === 1) {
        expect(left?.z).toBeLessThan(places[0].z);
      }
    }),
  );
});

it("looks up only integer seat indices inside the layout", () => {
  fc.assert(
    fc.property(fc.integer(), (seat) => {
      expect(seatPlaceOf(SUV_SEATS, seat)).toBe(
        seat >= 0 && seat < places.length ? places[seat] : undefined,
      );
      expect(seatPlaceOf(SUV_SEATS, seat + 0.5)).toBeUndefined();
    }),
  );
});
