import * as fc from "fast-check";
import { expect, it } from "vitest";
import { asVehicleId, type PlayerId } from "../../../src/domain/shared/ids";
import { VEHICLE_KINDS } from "../../../src/domain/vehicle/kind";
import { BulldozerDrive } from "../../../src/domain/vehicle/kinds/bulldozer/drive";
import { CamperDrive } from "../../../src/domain/vehicle/kinds/camper/drive";
import { CAMPER_SPEC } from "../../../src/domain/vehicle/kinds/camper/spec";
import {
  createVehicle,
  entityContractOf,
  profileOf,
} from "../../../src/domain/vehicle/kinds/index";
import { ScooterDrive } from "../../../src/domain/vehicle/kinds/scooter/drive";
import { SCOOTER_SPEC } from "../../../src/domain/vehicle/kinds/scooter/spec";
import { SuvDrive } from "../../../src/domain/vehicle/kinds/suv/drive";
import { SUV_SPEC } from "../../../src/domain/vehicle/kinds/suv/spec";
import { stepBank } from "../../../src/domain/vehicle/motion/bank";
import { FORMS } from "../../../src/domain/vehicle/motion/forms";
import { bankCommand } from "../../../src/domain/vehicle/motion/transformingEntity";
import { turnFraction } from "../../../src/domain/vehicle/motion/turn";
import { DRIVER_SEAT } from "../../../src/domain/vehicle/seats";
import { normalizedYaw } from "../../support/arbitraries";
import { PropertyLog } from "../../support/engineCommands";
import { expectDeclaredCommand } from "../../support/entityContract";
import { KIND_LIMITS } from "../../support/kindLimits";
import { riderId, riderViews, tickSamples } from "../../support/vehicleFuzz";
import { waterSensors } from "../../support/waterDepth";

const EPSILON = 1e-9;

it.each(VEHICLE_KINDS)(
  "never sends a %s entity property the value it already has",
  async (kind) => {
    const chosen = profileOf(kind).boarding.order === "chosen";
    await fc.assert(
      fc.property(normalizedYaw, tickSamples(kind, 80), (yaw, samples) => {
        const vehicle = createVehicle(kind, asVehicleId("v"), yaw);
        const log = new PropertyLog();
        samples.forEach((s, tick) => {
          const out = vehicle.tick({
            headlights: false,
            tick,
            riders: riderViews(kind, s.riders, vehicle.yaw),
            testInput: s.testInput,
            deckSeatInputs: s.deckSeatInputs,
            ...(chosen ? { deckSeatRiders: [] } : {}),
            velocity: s.velocity,
            onGround: s.onGround,
            ...waterSensors(s.depth, s.below),
            blockTypes: (cells) => cells.map(() => "minecraft:air"),
            solidAt: () => s.solid,
            nearby: () => [],
          });
          const repeated = [
            ...log.record(out.stepCommands),
            ...log.record(out.finalCommands),
          ];
          expect(repeated, `tick ${tick}`).toEqual([]);
        });
      }),
      { numRuns: 500 },
    );
  },
);

it.each(VEHICLE_KINDS)(
  "keeps speed, heading, driver, seats and entity commands valid over random rides for %s (ADR 0010, 0019, 0055)",
  async (kind) => {
    const profile = profileOf(kind);
    const contract = entityContractOf(kind);
    const limits = KIND_LIMITS[kind].motion;
    const chosen = profile.boarding.order === "chosen";
    await fc.assert(
      fc.property(
        fc.double({ min: -180, max: 180, noNaN: true }),
        tickSamples(kind, 60),
        (yaw, samples) => {
          const vehicle = createVehicle(kind, asVehicleId("v"), yaw);
          let lastRiders = new Set<PlayerId>();
          samples.forEach((s, tick) => {
            const riders = riderViews(kind, s.riders, vehicle.yaw);
            const ids = new Set(riders.map((r) => r.id));
            const out = vehicle.tick({
              headlights: false,
              tick,
              riders,
              testInput: s.testInput,
              deckSeatInputs: s.deckSeatInputs,
              ...(chosen ? { deckSeatRiders: [] } : {}),
              velocity: s.velocity,
              onGround: s.onGround,
              ...waterSensors(s.depth, s.below),
              blockTypes: (cells) => cells.map(() => "minecraft:air"),
              solidAt: () => s.solid,
              nearby: () => [],
            });

            expect(vehicle.speed).toBeGreaterThanOrEqual(
              -limits.maxReverse - EPSILON,
            );
            expect(vehicle.speed).toBeLessThanOrEqual(
              limits.maxSpeed + EPSILON,
            );

            expect(Number.isFinite(vehicle.yaw)).toBe(true);
            expect(out.yaw).toBe(vehicle.yaw);
            expect(out.yaw).toBeGreaterThan(-180);
            expect(out.yaw).toBeLessThanOrEqual(180);
            for (const axis of [out.impulse.x, out.impulse.y, out.impulse.z])
              expect(Number.isFinite(axis)).toBe(true);

            if (ids.size === 0) expect(out.driverId).toBeUndefined();
            if (out.driverId !== undefined)
              expect(ids.has(out.driverId)).toBe(true);
            // A chosen-seat kind seats a rider by their chosen seat, so the
            // front rider drives after the driver leaves whatever their slot.
            if (!chosen)
              expect(out.driverId).toBe(
                ids.has(riderId(DRIVER_SEAT))
                  ? riderId(DRIVER_SEAT)
                  : undefined,
              );

            // Only a departing rider vacates a seat (ADR 0128).
            if (
              kind === "camper" ||
              kind === "scooter" ||
              [...lastRiders].every((id) => ids.has(id))
            )
              expect(out.finalCommands).toEqual([]);

            for (const command of [...out.stepCommands, ...out.finalCommands])
              expectDeclaredCommand(command, contract, profile);

            expect(typeof out.riders.thirdPerson).toBe("boolean");
            expect(typeof out.riders.underwater).toBe("boolean");

            lastRiders = ids;
          });
        },
      ),
      { numRuns: 500 },
    );
  },
);

it("sends the same bank commands as the per-kind turn profiles over random rides", async () => {
  const profiles = [
    [SuvDrive, { ...SUV_SPEC, bankEasing: "smooth" }],
    [CamperDrive, { ...CAMPER_SPEC, bankEasing: "constant" }],
    [ScooterDrive, { ...SCOOTER_SPEC, bankEasing: "smooth" }],
    [BulldozerDrive, undefined],
  ] as const;
  // Random water or ground contact ends scooter hover almost immediately.
  const turns = fc
    .tuple(
      fc.constantFrom("hover", "submarine"),
      fc.array(fc.constantFrom(-1, -0.5, 0.5, 1), {
        minLength: 5,
        maxLength: 60,
      }),
    )
    .map(([form, steering]) => ({
      form,
      samples: steering.map((moveX) => ({
        testInput: { moveX, moveY: 1, jump: false },
        riders: [],
        velocity: { x: 0, y: 0, z: 0 },
        onGround: false,
        solid: false,
        depth: form === "hover" ? 0 : 5,
        below: false,
      })),
    }));
  const rides = fc.oneof(
    fc.record({
      form: fc.constantFrom(...FORMS),
      samples: tickSamples("suv", 60),
    }),
    turns,
  );
  await fc.assert(
    fc.property(rides, ({ form, samples }) => {
      for (const [Drive, profile] of profiles) {
        const drive = new Drive(0, { form });
        let sent: number | undefined;
        samples.forEach((s, tick) => {
          const before = drive.yaw;
          const out = drive.step(s.testInput ?? s.riders[0]?.raw, {
            tick,
            deckSeatInputs: [],
            velocity: s.velocity,
            onGround: s.onGround,
            ...waterSensors(s.depth, s.below),
            blockTypes: (cells) => cells.map(() => "minecraft:air"),
            solidAt: () => s.solid,
          });
          const bank = profile
            ? stepBank(
                sent ?? 0,
                turnFraction(before, drive.yaw, profile.turnRate),
                drive.form,
                profile,
              )
            : 0;
          const commands = out.commands.filter(
            (c) => c.type === "setProperty" && c.name === "bank",
          );
          expect(commands).toEqual(bank === sent ? [] : [bankCommand(bank)]);
          sent = bank;
        });
      }
    }),
  );
});
