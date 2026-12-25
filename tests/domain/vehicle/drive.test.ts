import * as fc from "fast-check";
import { expect, expectTypeOf, it } from "vitest";
import { forward, normalizeYaw } from "../../../src/domain/shared/vec";
import type { Drive, TickContext } from "../../../src/domain/vehicle/drive";
import {
  SPORTSBOAT_WATER,
  SportsboatDrive,
} from "../../../src/domain/vehicle/kinds/sportsboat/drive";
import { SPORTSBOAT_MOTION } from "../../../src/domain/vehicle/kinds/sportsboat/profile";
import { SuvDrive } from "../../../src/domain/vehicle/kinds/suv/drive";
import { MOTION } from "../../../src/domain/vehicle/motion/constants";
import { FORMS } from "../../../src/domain/vehicle/motion/forms";
import { SPEC } from "../../../src/domain/vehicle/spec";
import type { VehicleTickInput } from "../../../src/domain/vehicle/vehicle";
import { yaw } from "../../support/arbitraries";
import { propertyValue } from "../../support/engineCommands";
import { driveTicks } from "../../support/engineModel";
import { waterSensors } from "../../support/waterDepth";

const number = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true });

/** A stopped vehicle with no blocks around it. */
function stillContext(onGround: boolean, waterDepth = 0): TickContext {
  return {
    deckSeatInputs: [],
    tick: 0,
    velocity: { x: 0, y: 0, z: 0 },
    onGround,
    ...waterSensors(waterDepth),
    blockTypes: () => [],
    solidAt: () => false,
  };
}

it("starts the SUV in the given form and sends level bank and the first gear position", async () => {
  await fc.assert(
    fc.property(fc.constantFrom(...FORMS), yaw, (form, heading) => {
      const drive = new SuvDrive(heading, { form });
      expect(drive.form).toBe(form);
      const out = drive.step(
        { moveX: 0, moveY: 0, jump: false },
        stillContext(form === "car", form === "submarine" ? 4 : 0),
      );
      expect(drive.form).toBe(form);
      expect(propertyValue(out.commands, "gear_down")).toBe(
        form === "car" || form === "submarine",
      );
      expect(propertyValue(out.commands, "bank")).toBe(0);
    }),
  );
});

it("keeps an SUV drive started in hover hovering with the gear folded on its first airborne tick", () => {
  const drive = new SuvDrive(0, { form: "hover" });
  const result = drive.step(
    { moveX: 0, moveY: 0, jump: false },
    stillContext(false),
  );
  expect(propertyValue(result.commands, "form")).toBeUndefined();
  expect(propertyValue(result.commands, "gear_down")).toBe(false);
  expect(propertyValue(result.commands, "bank")).toBe(0);
  expect(drive.form).toBe("hover");
});

it("aligns a boat below mountAlignSpeed and keeps its heading at or above it, without changing speed (ADR 0019)", async () => {
  await fc.assert(
    fc.property(
      yaw,
      number(30, 90),
      number(0, MOTION.mountAlignSpeed * 0.99),
      number(MOTION.mountAlignSpeed, SPORTSBOAT_MOTION.maxReverse),
      fc.integer({ min: 1, max: 80 }),
      (heading, turn, slow, fast, ticks) => {
        const driverYaw = heading + turn;
        for (const sign of [-1, 1]) {
          const accel =
            sign > 0 ? SPORTSBOAT_MOTION.accel : SPORTSBOAT_MOTION.reverseAccel;
          for (const [target, duration] of [
            [slow, 1],
            [fast, ticks],
            [MOTION.mountAlignSpeed, 1],
            [accel, ticks],
          ] as const) {
            const drive = new SportsboatDrive(heading, {});
            driveTicks(
              drive,
              {
                moveX: 0,
                moveY: sign * Math.min(1, target / accel) * SPEC.throttleFullAt,
                jump: false,
              },
              stillContext(false, 0.5),
              duration,
              SPORTSBOAT_WATER.drag,
            );
            const { speed, yaw: before } = drive;
            if (duration === 1 && target === MOTION.mountAlignSpeed)
              expect(Math.abs(speed)).toBe(target);
            drive.onDriverMounted(driverYaw);
            expect(drive.yaw).toBe(
              Math.abs(speed) < MOTION.mountAlignSpeed
                ? normalizeYaw(driverYaw)
                : before,
            );
            expect(drive.speed).toBe(speed);
          }
        }
      },
    ),
  );
});

it("aligns a stopped SUV but keeps a moving SUV's heading and speed on mounting (ADR 0019)", async () => {
  await fc.assert(
    fc.property(yaw, number(30, 90), (heading, turn) => {
      const driverYaw = heading + turn;
      const stopped = new SuvDrive(heading, {});
      stopped.onDriverMounted(driverYaw);
      expect(stopped.yaw).toBe(normalizeYaw(driverYaw));
      expect(stopped.speed).toBe(0);
      for (const moveY of [-1, 1]) {
        const drive = new SuvDrive(heading, {});
        for (let tick = 0; tick < 20; tick++) {
          const f = forward(drive.yaw);
          drive.step(
            { moveX: 0, moveY, jump: false },
            {
              ...stillContext(true),
              tick,
              velocity: { x: f.x * drive.speed, y: 0, z: f.z * drive.speed },
            },
          );
        }
        const { speed, yaw: before } = drive;
        expect(Math.abs(speed)).toBeGreaterThanOrEqual(MOTION.mountAlignSpeed);
        drive.onDriverMounted(driverYaw);
        expect(drive.yaw).toBe(before);
        expect(drive.speed).toBe(speed);
      }
    }),
  );
});

it("keeps the ram target query out of the drive's sensors (ADR 0083)", () => {
  expectTypeOf<TickContext>().not.toHaveProperty("nearby");
  expectTypeOf<VehicleTickInput>().toHaveProperty("nearby");
});

it("requires a drive with equipment to provide all three controls", () => {
  type PartialDrive = Omit<Drive, "equipment"> & {
    equipment: { cycle: () => boolean };
  };
  // @ts-expect-error A cycle-only drive lacks state and force.
  expectTypeOf<PartialDrive>().toMatchTypeOf<Drive>();
});
