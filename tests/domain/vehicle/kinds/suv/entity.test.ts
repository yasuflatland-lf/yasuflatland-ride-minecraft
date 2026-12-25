import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  doorCommands,
  SUV_ENTITY,
} from "../../../../../src/domain/vehicle/kinds/suv/entity";
import { FORMS } from "../../../../../src/domain/vehicle/motion/forms";
import { seatIndex } from "../../../../../src/domain/vehicle/seats";

it("opens the declared seat door with sound and ignores seats without a door", async () => {
  await fc.assert(
    fc.property(
      fc.oneof(fc.nat(), fc.integer({ min: 0, max: 3 })).map(seatIndex),
      (seat) => {
        const door = SUV_ENTITY.animations[seat];
        expect(doorCommands(seat)).toStrictEqual(
          door === undefined
            ? []
            : [
                { type: "playAnimation", name: door },
                { type: "playSound", name: "random.door_open" },
              ],
        );
      },
    ),
  );
});

it("declares the established form values in their engine order", () => {
  expect(FORMS).toEqual(["car", "takeoff", "hover", "landing", "submarine"]);
});
