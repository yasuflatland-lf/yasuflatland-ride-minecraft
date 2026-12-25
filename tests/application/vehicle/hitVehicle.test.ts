import * as fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { HitVehicle } from "../../../src/application/vehicle/hitVehicle";
import { asPlayerId, asVehicleId } from "../../../src/domain/shared/ids";
import { VEHICLE_KINDS } from "../../../src/domain/vehicle/kind";
import { DECOR_CELLS } from "../../../src/domain/vehicle/kinds/camper/decor";
import {
  CAMPER_SAVED,
  CAMPING_GEAR_IDS,
  createVehicle,
  fleetLimitOf,
  rebuildVehicle,
} from "../../../src/domain/vehicle/kinds/index";
import { SuvDrive } from "../../../src/domain/vehicle/kinds/suv/drive";
import { SUV_PROFILE } from "../../../src/domain/vehicle/kinds/suv/profile";
import { SPEC } from "../../../src/domain/vehicle/spec";
import { Vehicle } from "../../../src/domain/vehicle/vehicle";
import { riderView } from "../../support/riders";
import {
  FakeClock,
  FakeFleetRepository,
  FakeWorld,
  InMemoryRepo,
  stillTick,
} from "./fakes";

describe("HitVehicle (ADR 0008)", () => {
  it("on the third hit, removes the vehicle, discards the aggregate, then drops the item", () => {
    const world = new FakeWorld();
    const repo = new InMemoryRepo();
    repo.save(createVehicle("suv", asVehicleId("a"), 0));
    const fleets = new FakeFleetRepository(fleetLimitOf);
    fleets.state = {
      order: ["a", "b"].map((id) => ({
        id: asVehicleId(id),
        kind: "suv" as const,
      })),
      evicted: [],
    };
    const clock = new FakeClock();
    const uc = new HitVehicle(world, repo, fleets, clock);
    expect(
      [1, 2, 3].map((tick) => {
        clock.tick = tick;
        return uc.execute({
          playerId: asPlayerId("p"),
          vehicleId: asVehicleId("a"),
          fromDeck: false,
        });
      }),
    ).toEqual([false, false, true]);
    expect(world.calls).toEqual(["itemReturnOf:a", "remove:a", "returnItem:a"]);
    expect(repo.get(asVehicleId("a"))).toBeUndefined();
    // A broken vehicle no longer counts toward the limit (ADR 0038).
    expect(fleets.state.order).toEqual([{ id: "b", kind: "suv" }]);
  });

  it("returns the vehicle item and cargo only after retirement, including after a removal retry", async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom(...VEHICLE_KINDS),
        fc.array(fc.constantFrom(...CAMPING_GEAR_IDS)),
        fc.boolean(),
        (kind, items, failRemove) => {
          const vehicleId = asVehicleId("a");
          const world = new FakeWorld();
          const repo = new InMemoryRepo();
          const vehicle = createVehicle(kind, vehicleId, 0);
          const cargo = kind === "camper" ? items : [];
          if (kind === "camper")
            vi.spyOn(vehicle, "cargo").mockReturnValue(cargo);
          repo.save(vehicle);
          const fleets = new FakeFleetRepository(fleetLimitOf);
          const initialState = {
            order: [{ id: vehicleId, kind }],
            evicted: [],
          };
          fleets.state = initialState;
          const clock = new FakeClock();
          const uc = new HitVehicle(world, repo, fleets, clock);
          const hit = () => {
            clock.tick++;
            return uc.execute({
              playerId: asPlayerId("p"),
              vehicleId,
              fromDeck: false,
            });
          };
          const give = world.returnItem.bind(world);
          const returnItem = vi
            .spyOn(world, "returnItem")
            .mockImplementation((item) => {
              expect(repo.get(vehicleId)).toBeUndefined();
              expect(fleets.state.order).toEqual([]);
              expect(fleets.saves).toBe(1);
              give(item);
            });

          if (failRemove) {
            world.failRemoveOn = vehicleId;
            expect([hit(), hit()]).toEqual([false, false]);
            expect(hit).toThrow("remove");
            expect(world.calls).toEqual(["itemReturnOf:a"]);
            expect(repo.get(vehicleId)).toBe(vehicle);
            expect(fleets.state).toEqual(initialState);
            expect(fleets.saves).toBe(0);
            world.failRemoveOn = undefined;
          }

          expect([hit(), hit(), hit()]).toEqual([false, false, true]);
          expect(world.calls).toEqual([
            ...(failRemove ? ["itemReturnOf:a"] : []),
            "itemReturnOf:a",
            "remove:a",
            "returnItem:a",
            ...(cargo.length > 0 ? [`giveDecor:p:${cargo.join(",")}`] : []),
          ]);
          expect(returnItem).toHaveBeenCalledExactlyOnceWith({
            item: "a",
            dimension: "minecraft:overworld",
            at: { x: 1, y: 2, z: 3 },
            receiver: undefined,
          });
        },
      ),
    );
  });

  it("takes three hits from the same player even when other players hit in between", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 2, max: SPEC.takeBack.resetTicks }),
        fc.integer({ min: 0, max: SPEC.takeBack.resetTicks }),
        (secondHitTick, lastGap) => {
          const world = new FakeWorld();
          const repo = new InMemoryRepo();
          const vehicleId = asVehicleId("a");
          repo.save(createVehicle("suv", vehicleId, 0));
          const clock = new FakeClock();
          const uc = new HitVehicle(
            world,
            repo,
            new FakeFleetRepository(fleetLimitOf),
            clock,
          );
          const hit = (player: string, tick: number) => {
            clock.tick = tick;
            return uc.execute({
              playerId: asPlayerId(player),
              vehicleId,
              fromDeck: false,
            });
          };

          expect([hit("p1", 0), hit("p2", 1), hit("p3", 2)]).toEqual([
            false,
            false,
            false,
          ]);
          expect(hit("p1", secondHitTick)).toBe(false);
          expect(world.calls).toEqual([]);
          expect(hit("p1", secondHitTick + lastGap)).toBe(true);
          expect(world.calls).toEqual([
            "itemReturnOf:a",
            "remove:a",
            "returnItem:a",
          ]);
        },
      ),
    );
  });

  function pickup(world = new FakeWorld()) {
    const repo = new InMemoryRepo();
    const vehicle = createVehicle("suv", asVehicleId("a"), 0);
    repo.save(vehicle);
    const clock = new FakeClock();
    const action = new HitVehicle(
      world,
      repo,
      new FakeFleetRepository(fleetLimitOf),
      clock,
    );
    function hit(player: string, tick: number) {
      clock.tick = tick;
      return action.execute({
        playerId: asPlayerId(player),
        vehicleId: vehicle.id,
        fromDeck: false,
      });
    }
    return { vehicle, hit };
  }

  it("does not count hits on an occupied vehicle and does not reset the count", () => {
    const { vehicle, hit } = pickup();
    expect(hit("p", 0)).toBe(false);
    vehicle.tick({
      headlights: false,
      tick: 1,
      riders: [riderView("driver")],
      deckSeatInputs: [],
      location: { x: 0.5, y: 64, z: 0.5 },
      velocity: { x: 0, y: 0, z: 0 },
      onGround: true,
      solidAt: () => false,
      waterAt: () => false,
      nearby: () => [],
      blockTypes: () => [],
    });
    expect(hit("p", 1)).toBe(false);
    expect(hit("p", 2)).toBe(false);
    stillTick(vehicle, 3);
    expect(hit("p", 3)).toBe(false);
    expect(hit("p", 4)).toBe(true);
  });

  it("expires a player's hits even if another player hit the vehicle recently", () => {
    const { hit } = pickup();
    const window = SPEC.takeBack.resetTicks;
    expect(hit("first", 0)).toBe(false);
    expect(hit("first", 1)).toBe(false);
    expect(hit("second", window)).toBe(false);
    expect(hit("first", window + 2)).toBe(false);
    expect(hit("second", window + 3)).toBe(false);
    expect(hit("second", window + 4)).toBe(true);
  });

  it("keeps the other player's progress when removal fails", () => {
    const world = new FakeWorld();
    const { hit, vehicle } = pickup(world);
    world.failRemoveOn = vehicle.id;
    expect(hit("first", 0)).toBe(false);
    expect(hit("second", 1)).toBe(false);
    expect(hit("first", 2)).toBe(false);
    expect(hit("second", 3)).toBe(false);
    expect(() => hit("first", 4)).toThrow("remove");
    expect(world.calls).toEqual(["itemReturnOf:a"]);
    world.failRemoveOn = undefined;
    expect(hit("second", 5)).toBe(true);
  });

  it("returns cargo after retirement even without a vehicle item", () => {
    const repo = new InMemoryRepo();
    const vehicle = createVehicle("camper", asVehicleId("a"), 0);
    vi.spyOn(vehicle, "cargo").mockReturnValue(["mug_pair"]);
    repo.save(vehicle);
    const world = new FakeWorld();
    const action = new HitVehicle(
      {
        itemReturnOf: () => undefined,
        removeVehicle: (id) => world.removeVehicle(id),
        returnItem: (item) => world.returnItem(item),
        giveDecorItems: (to, cargo) => world.giveDecorItems(to, cargo),
      },
      repo,
      new FakeFleetRepository(fleetLimitOf),
      new FakeClock(),
    );
    const hit = () =>
      action.execute({
        playerId: asPlayerId("p"),
        vehicleId: vehicle.id,
        fromDeck: false,
      });
    expect([hit(), hit(), hit()]).toEqual([false, false, true]);
    expect(world.calls).toEqual(["remove:a", "giveDecor:p:mug_pair"]);
  });

  it("never counts hits from the deck toward breaking the vehicle", async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1, max: 20 }), (hits) => {
        const world = new FakeWorld();
        const repo = new InMemoryRepo();
        const vehicle = createVehicle("sportsboat", asVehicleId("a"), 0);
        repo.save(vehicle);
        const clock = new FakeClock();
        const uc = new HitVehicle(
          world,
          repo,
          new FakeFleetRepository(fleetLimitOf),
          clock,
        );
        for (let tick = 1; tick <= hits; tick++) {
          clock.tick = tick;
          expect(
            uc.execute({
              playerId: asPlayerId("p"),
              vehicleId: asVehicleId("a"),
              fromDeck: true,
            }),
          ).toBe(false);
          expect(world.calls).toEqual([]);
          expect(repo.get(asVehicleId("a"))).toBe(vehicle);
        }
        expect(
          [1, 2, 3].map((offset) => {
            clock.tick = hits + offset;
            return uc.execute({
              playerId: asPlayerId("p"),
              vehicleId: asVehicleId("a"),
              fromDeck: false,
            });
          }),
        ).toEqual([false, false, true]);
      }),
    );
  });

  it("does nothing for a vehicle not in the repository", () => {
    const world = new FakeWorld();
    const clock = new FakeClock();
    expect(
      new HitVehicle(
        world,
        new InMemoryRepo(),
        new FakeFleetRepository(fleetLimitOf),
        clock,
      ).execute({
        playerId: asPlayerId("p"),
        vehicleId: asVehicleId("x"),
        fromDeck: false,
      }),
    ).toBe(false);
    expect(world.calls).toEqual([]);
  });

  it("gives the hitter the drive's cargo even when the vehicle has no room", () => {
    const drive = Object.assign(new SuvDrive(0, {}), {
      cargo: () => ["percolator", "mug_pair", "percolator"],
    });
    const car = new Vehicle(asVehicleId("car"), SUV_PROFILE, drive);
    const repo = new InMemoryRepo();
    repo.save(car);
    const world = new FakeWorld();
    const clock = new FakeClock();
    const uc = new HitVehicle(
      world,
      repo,
      new FakeFleetRepository(fleetLimitOf),
      clock,
    );
    expect(
      [1, 2, 3].map((tick) => {
        clock.tick = tick;
        return uc.execute({
          playerId: asPlayerId("p"),
          vehicleId: car.id,
          fromDeck: false,
        });
      }),
    ).toEqual([false, false, true]);
    expect(world.calls).toEqual([
      "itemReturnOf:car",
      "remove:car",
      "returnItem:car",
      "giveDecor:p:percolator,mug_pair,percolator",
    ]);
  });

  it("gives back stowed decor when the camper breaks (ADR 0103)", () => {
    // One item per standing cell, a cell holds one item (ADR 0107), and one per end of a
    // shelf board, the table, or a wall cabinet compartment (ADR 0108, 0114).
    const standing = DECOR_CELLS.flatMap(({ slots }) =>
      slots
        .filter((s, i) => !s.hanging && (i === 0 || s.pair))
        .map((s) => ({
          slot: s.id,
          item: s.pair?.kind === "drawers" ? "mug_pair" : "potted_plant",
        })),
    );
    const saved = [
      ...standing,
      { slot: "wall_cabinet_front", item: "book_stack" },
      { slot: "wall_cabinet_rear", item: "toaster" },
    ];
    const repo = new InMemoryRepo();
    const car = rebuildVehicle("camper", asVehicleId("car"), 0, [], {
      [CAMPER_SAVED.decor]: JSON.stringify(saved),
    });
    repo.save(car);
    const world = new FakeWorld();
    const clock = new FakeClock();
    const uc = new HitVehicle(
      world,
      repo,
      new FakeFleetRepository(fleetLimitOf),
      clock,
    );
    for (const tick of [1, 2, 3]) {
      clock.tick = tick;
      uc.execute({
        playerId: asPlayerId("p"),
        vehicleId: car.id,
        fromDeck: false,
      });
    }
    const delivery = world.calls.filter((call) =>
      call.startsWith("giveDecor:p:"),
    );
    expect(delivery).toHaveLength(1);
    expect(delivery[0]?.slice("giveDecor:p:".length).split(",").sort()).toEqual(
      saved.map((d) => d.item).sort(),
    );
    expect(saved).toHaveLength(20);
  });
});
