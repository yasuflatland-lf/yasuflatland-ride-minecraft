import * as fc from "fast-check";
import { expect, it } from "vitest";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { forward } from "../../../src/domain/shared/vec";
import { Crew } from "../../../src/domain/vehicle/crew";
import { VEHICLE_KINDS } from "../../../src/domain/vehicle/kind";
import { profileOf } from "../../../src/domain/vehicle/kinds/index";
import { SUV_PROFILE } from "../../../src/domain/vehicle/kinds/suv/profile";
import { Seating } from "../../../src/domain/vehicle/seating";
import { engineSlot, seatIndex } from "../../../src/domain/vehicle/seats";
import { SPEC } from "../../../src/domain/vehicle/spec";
import { riderPos } from "../../support/riders";

it("delegates seating and waits only within the driver handover window", async () => {
  const riders = fc.uniqueArray(
    fc.record({
      id: fc.constantFrom("a", "b", "c", "d"),
      seat: fc.integer({ min: 0, max: 3 }).map(seatIndex),
      slot: fc.integer({ min: 0, max: 3 }).map(engineSlot),
    }),
    { selector: (r) => r.id, maxLength: 4 },
  );
  await fc.assert(
    fc.property(
      fc.array(
        fc.record({
          riders,
          yaw: fc.integer({ min: -180, max: 180 }),
        }),
        { maxLength: 30 },
      ),
      (ticks) => {
        const crew = new Crew(SUV_PROFILE);
        const seating = new Seating(SUV_PROFILE.seats.positions);
        let lastDriver = Number.NEGATIVE_INFINITY;
        for (const [tick, snapshot] of ticks.entries()) {
          const f = forward(snapshot.yaw);
          const list = snapshot.riders.map((r) => {
            const at = SUV_PROFILE.seats.positions[r.seat];
            if (!at) throw new Error("Missing seat");
            const offset = {
              x: f.z * at.x + f.x * at.z,
              z: -f.x * at.x + f.z * at.z,
            };
            return riderPos(r.id, { slot: r.slot, offset });
          });
          const expected = seating.update(list, f);
          const actual = crew.update(list, f, []);
          if (expected.driver) lastDriver = tick;
          expect(actual).toEqual({
            ...expected,
            chosen: undefined,
            awaitingDriver:
              !expected.driver &&
              list.length > 0 &&
              tick - lastDriver <= SPEC.driverHandoverTicks,
          });
          expect(crew.driver).toBe(seating.driver);
          expect(crew.occupied).toBe(seating.occupied);
          expect(crew.riders()).toEqual(seating.riders());
          expect(crew.riders().size).toBe(crew.taken().size);
          if (crew.driver !== undefined)
            expect(crew.riders().has(crew.driver)).toBe(true);
          expect(crew.taken()).toEqual(seating.taken());
        }
      },
    ),
  );
});

it.each(VEHICLE_KINDS)(
  "reports chosen seats only for the sports boat and camper (%s)",
  (kind) => {
    const profile = profileOf(kind);
    const crew = new Crew(profile);
    const deck = [asPlayerId("deck")];
    const rider = riderPos("rider", { slot: engineSlot(0) });
    const { chosen, driver } = crew.update([rider], forward(0), deck);
    if (kind === "sportsboat" || kind === "camper") {
      expect(driver).toBeUndefined();
      expect(chosen?.held).toEqual(deck);
      expect(chosen?.seats[seatIndex(1)]).toBe(rider.id);
    } else {
      expect(driver).toBe(rider);
      expect(chosen).toBeUndefined();
    }
  },
);
