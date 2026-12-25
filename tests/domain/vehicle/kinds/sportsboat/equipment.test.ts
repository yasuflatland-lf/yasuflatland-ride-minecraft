import * as fc from "fast-check";
import { expect, it } from "vitest";
import { asPlayerId, asVehicleId } from "../../../../../src/domain/shared/ids";
import type { TickContext } from "../../../../../src/domain/vehicle/drive";
import { BLADE_SWITCH } from "../../../../../src/domain/vehicle/kinds/bulldozer/equipment";
import { SportsboatDrive } from "../../../../../src/domain/vehicle/kinds/sportsboat/drive";
import { ICEBREAKER_SWITCH } from "../../../../../src/domain/vehicle/kinds/sportsboat/equipment";
import { SPORTSBOAT_PROFILE } from "../../../../../src/domain/vehicle/kinds/sportsboat/profile";
import { engineSlot } from "../../../../../src/domain/vehicle/seats";
import { SPEC } from "../../../../../src/domain/vehicle/spec";
import { Vehicle } from "../../../../../src/domain/vehicle/vehicle";
import { defined } from "../../../../support/defined";

const ctx: TickContext = {
  tick: 0,
  location: { x: 0, y: 64, z: 0 },
  velocity: { x: 0, y: 0, z: 0 },
  deckSeatInputs: [],
  onGround: false,
  waterAt: () => true,
  solidAt: () => false,
  blockTypes: () => [],
};
const step = (drive: SportsboatDrive) =>
  drive
    .step(undefined, ctx)
    .commands.filter(
      (c) => c.type === "setProperty" && c.name === "icebreaker",
    );

it("restores only literal true and round trips state changes with one command per change", async () => {
  await fc.assert(
    fc.property(
      fc.oneof(fc.boolean(), fc.string(), fc.integer(), fc.constant(undefined)),
      fc.array(fc.boolean(), { minLength: 1, maxLength: 60 }),
      fc.boolean(),
      (restored, changes, docked) => {
        const drive = new SportsboatDrive(0, { icebreaker: restored, docked });
        let previous = restored === true;
        expect(drive.equipment.state(ICEBREAKER_SWITCH)).toBe(
          previous ? "on" : "off",
        );
        expect(step(drive)).toEqual([]);
        for (const on of changes) {
          expect(
            drive.equipment.force(ICEBREAKER_SWITCH, on ? "on" : "off"),
          ).toBe(true);
          expect(drive.equipment.state(ICEBREAKER_SWITCH)).toBe(
            on ? "on" : "off",
          );
          expect(step(drive)).toEqual(
            on === previous
              ? []
              : [{ type: "setProperty", name: "icebreaker", value: on }],
          );
          expect(step(drive)).toEqual([]);
          drive.resync();
          expect(step(drive)).toEqual([
            { type: "setProperty", name: "icebreaker", value: on },
          ]);
          expect(step(drive)).toEqual([]);
          previous = on;
        }
      },
    ),
  );
});

it("rejects unrelated items and invalid states without changing the mode", async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom(ICEBREAKER_SWITCH, BLADE_SWITCH),
      fc.oneof(fc.string(), fc.constantFrom("up", "down")),
      fc.boolean(),
      (item, state, on) => {
        fc.pre(
          item !== ICEBREAKER_SWITCH || (state !== "off" && state !== "on"),
        );
        const drive = new SportsboatDrive(0, { icebreaker: on });
        expect(drive.equipment.force(item, state)).toBe(false);
        if (item !== ICEBREAKER_SWITCH)
          expect(drive.equipment.state(item)).toBeUndefined();
        expect(drive.equipment.state(ICEBREAKER_SWITCH)).toBe(
          on ? "on" : "off",
        );
        expect(step(drive)).toEqual([]);
      },
    ),
  );
});

it("lets only the boat driver toggle through off, on and off", async () => {
  await fc.assert(
    fc.property(fc.integer({ min: 0, max: 10000 }), (tick) => {
      const drive = new SportsboatDrive(0, {});
      const riders = SPORTSBOAT_PROFILE.seats.positions
        .slice(0, 2)
        .map((offset, i) => ({
          id: asPlayerId(`rider_${i}`),
          slot: engineSlot(i),
          offset,
          yaw: 0,
          raw: { moveX: 0, moveY: 0, jump: false },
        }));
      const driver = defined(riders[0], "driver");
      const passenger = defined(riders[1], "passenger");
      const vehicle = Vehicle.withRidersAboard(
        asVehicleId("boat"),
        SPORTSBOAT_PROFILE,
        drive,
        riders,
        0,
      );
      expect(drive.equipment.state(ICEBREAKER_SWITCH)).toBe("off");
      for (const state of ["on", "off"]) {
        expect(
          vehicle.switchEquipment(passenger.id, ICEBREAKER_SWITCH, tick),
        ).toBe(false);
        expect(
          vehicle.switchEquipment(driver.id, ICEBREAKER_SWITCH, tick),
        ).toBe(true);
        expect(drive.equipment.state(ICEBREAKER_SWITCH)).toBe(state);
        tick += SPEC.equipmentSwitchCooldown + 1;
      }
    }),
  );
});
