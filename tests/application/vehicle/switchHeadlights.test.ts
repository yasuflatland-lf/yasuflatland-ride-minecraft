import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { DriveVehicles } from "../../../src/application/vehicle/driveVehicles";
import { SwitchFeedback } from "../../../src/application/vehicle/switchFeedback";
import { SwitchHeadlights } from "../../../src/application/vehicle/switchHeadlights";
import { asPlayerId, asVehicleId } from "../../../src/domain/shared/ids";
import { seatIndex } from "../../../src/domain/vehicle/seats";
import { SPEC } from "../../../src/domain/vehicle/spec";
import type { RiderView } from "../../../src/domain/vehicle/vehicle";
import { riderView } from "../../support/riders";
import {
  FakeClock,
  FakeWorld,
  InMemoryRepo,
  parkedCamper,
  snapshot,
  stillTick,
} from "./fakes";

// Seat positions of the driver (0) and front passenger (1) with the vehicle heading +z.
const SEAT_OFFSETS = [
  { x: -0.38, z: 0.2 },
  { x: 0.38, z: 0.2 },
] as const;

const rider = (id: string, seat: 0 | 1): RiderView =>
  riderView(id, { seat: seatIndex(seat), offset: SEAT_OFFSETS[seat] });

function setup() {
  const world = new FakeWorld();
  const repo = new InMemoryRepo();
  world.snapshots = [snapshot("a", { riders: [rider("d", 0), rider("p", 1)] })];
  const drive = new DriveVehicles(world, repo, {
    warn: (message) => {
      throw new Error(message);
    },
  });
  drive.execute(0);
  world.calls.length = 0;
  world.headlights.set("a", false);
  const clock = new FakeClock();
  return { world, drive, uc: new SwitchHeadlights(world, repo, clock), clock };
}

describe("SwitchHeadlights (ADR 0020)", () => {
  it("the driver turns the headlights on and off again", () => {
    const { world, uc, clock } = setup();
    expect(
      uc.execute({ playerId: asPlayerId("d"), vehicleId: asVehicleId("a") }),
    ).toBe(true);
    expect(world.headlights.get("a")).toBe(true);
    const later = SPEC.headlightSwitchCooldown;
    clock.tick = later;
    expect(
      uc.execute({ playerId: asPlayerId("d"), vehicleId: asVehicleId("a") }),
    ).toBe(true);
    expect(world.headlights.get("a")).toBe(false);
  });

  it("spends the cooldown on a missing entity and restores state from the next snapshot", () => {
    const { world, drive, clock, uc } = setup();
    const cmd = { playerId: asPlayerId("d"), vehicleId: asVehicleId("a") };
    world.headlights.delete("a");
    expect(uc.execute(cmd)).toBe(false);
    world.headlights.set("a", false);
    drive.execute(1);
    clock.tick = 1;
    expect(uc.execute(cmd)).toBe(false);
    clock.tick += SPEC.headlightSwitchCooldown;
    expect(uc.execute(cmd)).toBe(true);
    expect(world.headlights.get("a")).toBe(true);
  });

  it("a passenger cannot switch them", () => {
    const { world, uc } = setup();
    expect(
      uc.execute({ playerId: asPlayerId("p"), vehicleId: asVehicleId("a") }),
    ).toBe(false);
    expect(world.calls).toEqual([]);
  });

  it("the parked camper's deck seat at the wheel switches the headlights", () => {
    const { car, repo } = parkedCamper();
    expect(stillTick(car, 21, "d").dock).toBeDefined();
    const world = new FakeWorld();
    world.headlights.set("car", false);
    const clock = new FakeClock();
    const use = new SwitchHeadlights(world, repo, clock);
    const cmd = { playerId: asPlayerId("d"), vehicleId: car.id };
    expect(use.execute(cmd)).toBe(true);
    expect(world.headlights.get("car")).toBe(true);
    clock.tick = SPEC.headlightSwitchCooldown;
    expect(use.execute(cmd)).toBe(true);
    expect(world.headlights.get("car")).toBe(false);
    expect(use.execute({ ...cmd, playerId: asPlayerId("p") })).toBe(false);
  });

  it("one tap that arrives twice switches only once", () => {
    const { world, uc, clock } = setup();
    uc.execute({ playerId: asPlayerId("d"), vehicleId: asVehicleId("a") });
    clock.tick = 1;
    uc.execute({ playerId: asPlayerId("d"), vehicleId: asVehicleId("a") });
    expect(world.calls).toEqual(["headlights:a:true"]);
  });

  it("a held touch that repeats the use switches only once", () => {
    const { world, uc, clock } = setup();
    for (const tick of [0, 4, 8, 13, 17, 21]) {
      clock.tick = tick;
      uc.execute({ playerId: asPlayerId("d"), vehicleId: asVehicleId("a") });
    }
    expect(world.calls).toEqual(["headlights:a:true"]);
  });

  it("does nothing for a vehicle that is not loaded or no longer exists", () => {
    const { world, uc } = setup();
    expect(
      uc.execute({ playerId: asPlayerId("d"), vehicleId: asVehicleId("b") }),
    ).toBe(false);
    world.headlights.delete("a");
    expect(
      uc.execute({ playerId: asPlayerId("d"), vehicleId: asVehicleId("a") }),
    ).toBe(false);
    expect(world.calls).toEqual([]);
  });
});

it("reports the new headlight state only after a successful chase-camera switch", async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom("suv", "camper", "bulldozer"),
      fc.boolean(),
      fc.boolean(),
      (kind, thirdPerson, on) => {
        const world = new FakeWorld();
        const repo = new InMemoryRepo();
        const id = asVehicleId("a");
        world.snapshots = [
          snapshot(id, { kind, riders: [rider("d", 0)], headlights: on }),
        ];
        new DriveVehicles(world, repo, {
          warn: (message) => {
            throw new Error(message);
          },
        }).execute(0);
        world.headlights.set(id, on);
        const feedback = new SwitchFeedback(world, {
          isThirdPerson: () => thirdPerson,
        });
        const clock = new FakeClock();
        const use = new SwitchHeadlights(world, repo, clock, feedback);
        const cmd = { playerId: asPlayerId("d"), vehicleId: id };
        expect(use.execute({ ...cmd, playerId: asPlayerId("p") })).toBe(false);
        expect(use.execute({ ...cmd, vehicleId: asVehicleId("missing") })).toBe(
          false,
        );
        expect(world.messages).toEqual([]);
        expect(use.execute(cmd)).toBe(true);
        expect(world.messages).toEqual(
          thirdPerson
            ? [{ playerId: "d", name: on ? "headlights_off" : "headlights_on" }]
            : [],
        );
        expect(use.execute(cmd)).toBe(false);
        expect(world.messages).toHaveLength(thirdPerson ? 1 : 0);
        clock.tick += SPEC.headlightSwitchCooldown;
        world.headlights.delete(id);
        expect(use.execute(cmd)).toBe(false);
        expect(world.messages).toHaveLength(thirdPerson ? 1 : 0);
      },
    ),
  );
});
