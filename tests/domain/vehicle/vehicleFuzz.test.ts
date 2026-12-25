import * as fc from "fast-check";
import { expect, it } from "vitest";
import { asVehicleId, type PlayerId } from "../../../src/domain/shared/ids";
import {
  VEHICLE_KINDS,
  type VehicleKind,
} from "../../../src/domain/vehicle/kind";
import { BULLDOZER_MOTION } from "../../../src/domain/vehicle/kinds/bulldozer/profile";
import { CAMPER_MOTION } from "../../../src/domain/vehicle/kinds/camper/profile";
import {
  createVehicle,
  entityContractOf,
  profileOf,
} from "../../../src/domain/vehicle/kinds/index";
import { SCOOTER_MOTION } from "../../../src/domain/vehicle/kinds/scooter/profile";
import { SPORTSBOAT_MOTION } from "../../../src/domain/vehicle/kinds/sportsboat/profile";
import { SUV_MOTION } from "../../../src/domain/vehicle/kinds/suv/profile";
import type { MotionLimits } from "../../../src/domain/vehicle/motion/limits";
import { DRIVER_SEAT } from "../../../src/domain/vehicle/seats";
import { normalizedYaw } from "../../support/arbitraries";
import { PropertyLog } from "../../support/engineCommands";
import { expectDeclaredCommand } from "../../support/entityContract";
import { riderId, riderViews, tickSamples } from "../../support/vehicleFuzz";
import { waterSensors } from "../../support/waterDepth";

const LIMITS: Record<VehicleKind, MotionLimits> = {
  suv: SUV_MOTION,
  scooter: SCOOTER_MOTION,
  camper: CAMPER_MOTION,
  bulldozer: BULLDOZER_MOTION,
  sportsboat: SPORTSBOAT_MOTION,
};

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
    const limits = LIMITS[kind];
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
