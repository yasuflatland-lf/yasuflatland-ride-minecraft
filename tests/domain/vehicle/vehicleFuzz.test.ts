import assert from "node:assert/strict";
import * as fc from "fast-check";
import { expect, it } from "vitest";
import { asVehicleId, type PlayerId } from "../../../src/domain/shared/ids";
import type { Vec3 } from "../../../src/domain/shared/vec";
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
import type {
  TickOutcome,
  Vehicle,
  VehicleTickInput,
} from "../../../src/domain/vehicle/vehicle";
import { normalizedYaw } from "../../support/arbitraries";
import { defined } from "../../support/defined";
import { PropertyLog } from "../../support/engineCommands";
import { engineStep } from "../../support/engineModel";
import { expectDeclaredCommand } from "../../support/entityContract";
import { KIND_LIMITS } from "../../support/kindLimits";
import {
  blockTypesOf,
  flatGround,
  riderId,
  riderViews,
  solidAtOf,
  type TickSample,
  tickSamples,
} from "../../support/vehicleFuzz";
import { waterSensors } from "../../support/waterDepth";

const EPSILON = 1e-9;

function tickInput(
  vehicle: Vehicle,
  s: TickSample,
  tick: number,
  headlights: boolean,
): VehicleTickInput {
  const water = waterSensors(s.depth, s.below);
  const { kind } = vehicle;
  return {
    headlights,
    tick,
    riders: riderViews(kind, s.riders, vehicle.yaw, s.held),
    testInput: s.testInput,
    testHeld: s.held,
    deckSeatInputs: s.deckSeatInputs,
    ...(profileOf(kind).boarding.order === "chosen"
      ? { deckSeatRiders: [] }
      : {}),
    velocity: s.velocity,
    onGround: s.onGround,
    ...water,
    blockTypes: blockTypesOf(s.blocks),
    solidAt: solidAtOf(s.solid, water.location),
    nearby: () => s.nearby,
  };
}

function ride(vehicle: Vehicle) {
  const switches = profileOf(vehicle.kind).equipment?.switches ?? [];
  let headlights = false;
  return (s: TickSample, tick: number) => {
    for (const action of s.actions) {
      const id = riderId(action.seat);
      switch (action.type) {
        case "equipment": {
          if (!switches.length) break;
          const control = switches[action.index % switches.length];
          if (control) vehicle.switchEquipment(id, control, tick);
          break;
        }
        case "headlights": {
          const next = vehicle.switchHeadlights(id, tick);
          if (next !== undefined) headlights = next === "on";
          break;
        }
      }
    }
    return vehicle.tick(tickInput(vehicle, s, tick, headlights));
  };
}

function integerCell({ x, y, z }: Vec3) {
  return Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(z);
}

it.each(VEHICLE_KINDS)(
  "never sends a %s entity property the value it already has",
  async (kind) => {
    await fc.assert(
      fc.property(normalizedYaw, tickSamples(kind, 80), (yaw, samples) => {
        const vehicle = createVehicle(kind, asVehicleId("v"), yaw);
        const step = ride(vehicle);
        const log = new PropertyLog();
        samples.forEach((s, tick) => {
          const out = step(s, tick);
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
        normalizedYaw,
        tickSamples(kind, 60, { park: true }),
        (yaw, samples) => {
          const vehicle = createVehicle(kind, asVehicleId("v"), yaw);
          const step = ride(vehicle);
          let lastRiders = new Set<PlayerId>();
          samples.forEach((s, tick) => {
            const ids = new Set(s.riders.map((r) => riderId(r.seat)));
            const out = step(s, tick);
            for (const hit of out.hits)
              assert(s.nearby.some((e) => e.id === hit.id));
            for (const column of out.cut)
              assert(Object.values(column).every(Number.isInteger));
            for (const cell of out.clear) assert(integerCell(cell));
            for (const cell of out.pave?.cells ?? []) assert(integerCell(cell));

            assert(vehicle.speed >= -limits.maxReverse - EPSILON);
            assert(vehicle.speed <= limits.maxSpeed + EPSILON);

            assert(Number.isFinite(vehicle.yaw));
            assert.equal(out.yaw, vehicle.yaw);
            assert(out.yaw > -180);
            assert(out.yaw <= 180);
            for (const axis of [out.impulse.x, out.impulse.y, out.impulse.z])
              assert(Number.isFinite(axis));

            if (ids.size === 0) assert.equal(out.driverId, undefined);
            if (out.driverId !== undefined) assert(ids.has(out.driverId));
            // A chosen-seat kind seats a rider by their chosen seat, so the
            // front rider drives after the driver leaves whatever their slot.
            if (!chosen)
              assert.equal(
                out.driverId,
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
              assert.deepEqual(out.finalCommands, []);

            for (const command of [...out.stepCommands, ...out.finalCommands])
              expectDeclaredCommand(command, contract, profile);

            assert.equal(typeof out.riders.thirdPerson, "boolean");
            assert.equal(typeof out.riders.underwater, "boolean");

            lastRiders = ids;
          });
        },
      ),
      { numRuns: 500 },
    );
  },
);

function serialize(out: TickOutcome) {
  return JSON.stringify({ ...out, occupied: [...out.occupied].sort() });
}

it.each(VEHICLE_KINDS)(
  "ticks the same with another %s ticking in between",
  async (kind) => {
    const samples = tickSamples(kind, 60);
    await fc.assert(
      fc.property(normalizedYaw, samples, samples, (yaw, a, b) => {
        const makeA = () => ride(createVehicle(kind, asVehicleId("a"), yaw));
        const alone = makeA();
        const expected = a.map((sample, tick) =>
          serialize(alone(sample, tick)),
        );
        const together = makeA();
        const other = ride(createVehicle(kind, asVehicleId("b"), yaw));
        a.forEach((sample, tick) => {
          if (tick > 0)
            other(
              defined(b[(tick - 1) % b.length], "interleaved sample"),
              tick - 1,
            );
          assert.equal(serialize(together(sample, tick)), expected[tick]);
        });
      }),
      { numRuns: 300 },
    );
  },
);

const ENGINE_REST_THRESHOLD = 1e-6;

// A stale friction estimate from the random ride can amplify residual velocity.
// We haven't measured how the real engine handles such tiny velocities.
function engineVelocity(value: number) {
  return Math.abs(value) < ENGINE_REST_THRESHOLD ? 0 : value;
}

it.each(VEHICLE_KINDS)(
  "comes to rest and goes quiet after everyone leaves a %s",
  async (kind) => {
    await fc.assert(
      fc.property(normalizedYaw, tickSamples(kind, 60), (yaw, samples) => {
        const vehicle = createVehicle(kind, asVehicleId("v"), yaw);
        const step = ride(vehicle);
        const ground = { mu: 0.688 };
        const last = defined(samples.at(-1), "last ride sample");
        samples.slice(0, -1).forEach((sample, tick) => {
          step(sample, tick);
        });
        const { impulse } = step(last, samples.length - 1);
        let body = engineStep(
          { pos: { x: 0, z: 0 }, vel: last.velocity },
          impulse,
          ground,
        ).body;
        // Keep the last block types so automatic parking can either succeed or be obstructed.
        const empty = tickInput(
          vehicle,
          { ...flatGround, blocks: last.blocks },
          samples.length,
          false,
        );
        for (let i = 0; i < 600; i++) {
          body.vel = {
            x: engineVelocity(body.vel.x),
            z: engineVelocity(body.vel.z),
          };
          empty.tick = samples.length + i;
          empty.velocity = { ...body.vel, y: 0 };
          empty.location = { ...body.pos, y: 0 };
          const out = vehicle.tick(empty);
          if (i >= 580) {
            assert.equal(vehicle.speed, 0);
            assert.equal(out.impulse.x, 0);
            assert.equal(out.impulse.z, 0);
            assert.deepEqual(out.stepCommands, []);
            assert.deepEqual(out.finalCommands, []);
          }
          body = engineStep(body, out.impulse, ground).body;
        }
      }),
      { numRuns: 300 },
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
        ...flatGround,
        testInput: { moveX, moveY: 1, jump: false },
        onGround: false,
        depth: form === "hover" ? 0 : 5,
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
          const water = waterSensors(s.depth, s.below);
          const out = drive.step(s.testInput ?? s.riders[0]?.raw, {
            tick,
            deckSeatInputs: [],
            velocity: s.velocity,
            onGround: s.onGround,
            ...water,
            blockTypes: (cells) => cells.map(() => "minecraft:air"),
            solidAt: solidAtOf(s.solid, water.location),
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
