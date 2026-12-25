import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { forward, leftOf, type Vec2 } from "../../../src/domain/shared/vec";
import { SPORTSBOAT_PROFILE } from "../../../src/domain/vehicle/kinds/sportsboat/profile";
import { SUV_PROFILE } from "../../../src/domain/vehicle/kinds/suv/profile";
import {
  DECK_SEAT_HEIGHT,
  DRIVER_SEAT,
  deckSeatRise,
  engineSlot,
  halfSmallestSeatGap,
  nearestSeat,
  type SeatIndex,
  seatIndex,
  seatOfSlot,
  seatWorldPositions,
  toLocal,
} from "../../../src/domain/vehicle/seats";
import {
  blockCoordinate,
  coordinate,
  point2In,
  yaw,
} from "../../support/arbitraries";
import { defined } from "../../support/defined";

const seat = fc.integer({ min: 0, max: 3 }).map(seatIndex);
const SEATS = SUV_PROFILE.seats.positions;

describe("deckSeatRise", () => {
  const heightInHundredths = fc.integer({ min: 0, max: 300 });

  it("preserves hundredth-block offsets from the deck seat's built-in height", async () => {
    await fc.assert(
      fc.property(heightInHundredths, (height) => {
        expect(deckSeatRise(height / 100)).toBeCloseTo(
          (height - DECK_SEAT_HEIGHT * 100) / 100,
          12,
        );
      }),
    );
  });

  it("returns zero at the deck seat's built-in height", () => {
    expect(deckSeatRise(DECK_SEAT_HEIGHT)).toBe(0);
  });

  it("preserves the difference between any two hundredth-block heights", async () => {
    await fc.assert(
      fc.property(heightInHundredths, heightInHundredths, (first, second) => {
        expect(
          deckSeatRise(first / 100) - deckSeatRise(second / 100),
        ).toBeCloseTo((first - second) / 100, 12);
      }),
    );
  });
});

describe("halfSmallestSeatGap", () => {
  it("doubles to a distance no greater than any pair's gap and equal to at least one", async () => {
    // Nearby layouts can contain coincident seats with a zero gap.
    const block = blockCoordinate(100);
    const positions = fc.array(fc.record({ x: block, z: block }), {
      minLength: 2,
      maxLength: 6,
    });
    await fc.assert(
      fc.property(positions, (layout) => {
        const diameter = 2 * halfSmallestSeatGap(layout);
        const distances = layout.flatMap((seat, index) =>
          layout
            .slice(0, index)
            .map((other) => Math.hypot(seat.x - other.x, seat.z - other.z)),
        );
        for (const distance of distances) {
          expect(diameter).toBeLessThanOrEqual(distance);
        }
        expect(diameter).toBeCloseTo(Math.min(...distances), 12);
      }),
    );
  });

  it("uses the shortest Euclidean gap even when the seats are not adjacent in the layout", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: -100, max: 100 }),
        fc.integer({ min: -100, max: 100 }),
        fc.integer({ min: 1, max: 20 }),
        (x, z, scale) => {
          const layout = [
            { x: x - 10 * scale, z },
            { x, z },
            { x: x + 10 * scale, z },
            { x: x + 3 * scale, z: z + 4 * scale },
          ];
          expect(halfSmallestSeatGap(layout)).toBe((5 * scale) / 2);
        },
      ),
    );
  });

  it("gives the current sports boat a radius of 0.6 blocks", () => {
    expect(halfSmallestSeatGap(SPORTSBOAT_PROFILE.seats.positions)).toBe(0.6);
  });

  it("returns zero when there is no pair or two seats coincide", () => {
    const seat = { x: 1, z: 2 };
    expect(halfSmallestSeatGap([])).toBe(0);
    expect(halfSmallestSeatGap([seat])).toBe(0);
    expect(halfSmallestSeatGap([seat, seat])).toBe(0);
  });
});

function worldOffset(yawDeg: number, i: SeatIndex): Vec2 {
  const f = forward(yawDeg);
  const l = leftOf(f);
  const s = defined(SEATS[i], `seat ${i}`);
  return { x: l.x * s.x + f.x * s.z, z: l.z * s.x + f.z * s.z };
}

describe("seats (ADR 0019)", () => {
  it("seat 0 is front right (negative x = right, positive z = forward)", () => {
    const driver = defined(SEATS[DRIVER_SEAT], "driver seat");
    expect(driver.x).toBeLessThan(0);
    expect(driver.z).toBe(Math.max(...SEATS.map((seat) => seat.z)));
  });

  it("assigns an occupant at a seat position to that seat for any facing", async () => {
    await fc.assert(
      fc.property(yaw, seat, (y, i) => {
        expect(nearestSeat(toLocal(worldOffset(y, i), forward(y)), SEATS)).toBe(
          i,
        );
      }),
    );
  });

  it("assigns seats using a supplied layout for any facing", async () => {
    const positions = fc.uniqueArray(
      fc.record({
        x: fc.integer({ min: -10, max: 10 }),
        z: fc.integer({ min: -10, max: 10 }),
      }),
      { minLength: 1, maxLength: 8, selector: (p) => `${p.x},${p.z}` },
    );
    await fc.assert(
      fc.property(positions, yaw, (layout, heading) => {
        const f = forward(heading);
        const left = leftOf(f);
        for (const [i, position] of layout.entries()) {
          expect(nearestSeat(position, layout)).toBe(i);
          const offset = {
            x: left.x * position.x + f.x * position.z,
            z: left.z * position.x + f.z * position.z,
          };
          expect(nearestSeat(toLocal(offset, f), layout)).toBe(i);
        }
      }),
    );
  });

  it("breaks an exact tie on the centerline toward the lower seat index, the driver's side", async () => {
    await fc.assert(
      fc.property(fc.double({ min: -3, max: 3, noNaN: true }), (z) => {
        expect([0, 2]).toContain(nearestSeat({ x: 0, z }, SEATS));
      }),
    );
    expect(nearestSeat({ x: 0, z: 0.075 }, SEATS)).toBe(0);
    expect(nearestSeat({ x: 0, z: -0.8 }, SEATS)).toBe(2);
  });
});

it("recovers every local seat from its world position at any hold pose", async () => {
  const axis = coordinate();
  await fc.assert(
    fc.property(
      fc.record({ x: axis, y: axis, z: axis, yaw }),
      fc.array(point2In(), { maxLength: 8 }),
      (pose, positions) => {
        const world = seatWorldPositions(pose, positions);
        expect(world).toHaveLength(positions.length);
        for (const [index, point] of world.entries()) {
          const local = toLocal(
            { x: point.x - pose.x, z: point.z - pose.z },
            forward(pose.yaw),
          );
          // World translations round the seat coordinates before the inverse rotation.
          expect(local.x).toBeCloseTo(defined(positions[index], "seat").x, 7);
          expect(local.z).toBeCloseTo(defined(positions[index], "seat").z, 7);
          expect(point.y).toBe(pose.y);
        }
      },
    ),
  );
});

it("keeps the driver's seat at index zero for every facing (ADR 0019)", async () => {
  expect(DRIVER_SEAT).toBe(0);
  await fc.assert(
    fc.property(yaw, (y) => {
      expect(
        nearestSeat(toLocal(worldOffset(y, DRIVER_SEAT), forward(y)), SEATS),
      ).toBe(DRIVER_SEAT);
    }),
  );
});

const indexNumber = fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER });
for (const [name, make] of Object.entries({ seatIndex, engineSlot })) {
  it(`${name} preserves non-negative safe integers`, async () => {
    await fc.assert(
      fc.property(indexNumber, (n) => {
        expect(make(n)).toBe(n);
      }),
    );
  });
  it(`${name} rejects invalid indices`, async () => {
    await fc.assert(
      fc.property(
        fc.integer({ max: -1 }),
        fc
          .double({ noNaN: true, noDefaultInfinity: true })
          .filter((n) => !Number.isInteger(n)),
        (negative, fraction) => {
          for (const n of [
            negative,
            fraction,
            NaN,
            Infinity,
            -Infinity,
            Number.MAX_SAFE_INTEGER + 1,
          ])
            expect(() => make(n)).toThrow(RangeError);
        },
      ),
    );
  });
}
it("reads a slot as the same seat only within the layout", async () => {
  await fc.assert(
    fc.property(indexNumber, indexNumber, (s, count) => {
      expect(seatOfSlot(engineSlot(s), count)).toBe(
        s < count ? seatIndex(s) : undefined,
      );
      expect(seatOfSlot(engineSlot(s), s)).toBeUndefined();
    }),
  );
});
