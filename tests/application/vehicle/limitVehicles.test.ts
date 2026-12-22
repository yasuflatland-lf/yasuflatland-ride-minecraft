import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { LimitVehicles } from "../../../src/application/vehicle/limitVehicles";
import { retireVehicle } from "../../../src/application/vehicle/retireVehicle";
import {
  asPlayerId,
  asVehicleId,
  type VehicleId,
} from "../../../src/domain/shared/ids";
import {
  Fleet,
  type FleetEntry,
} from "../../../src/domain/vehicle/fleet/fleet";
import { VEHICLE_KINDS } from "../../../src/domain/vehicle/kind";
import {
  CAMPER_SAVED,
  createVehicle,
  fleetLimitOf,
  rebuildVehicle,
} from "../../../src/domain/vehicle/kinds/index";
import { SPEC } from "../../../src/domain/vehicle/spec";
import { FakeFleetRepository, FakeWorld, InMemoryRepo } from "./fakes";

const entry = (id: string) => ({ id: asVehicleId(id), kind: "suv" as const });
const entries = (ids: string[]) => ids.map(entry);

const ids = (n: number) => Array.from({ length: n }, (_, i) => `v${i}`);
const full = ids(SPEC.maxUnownedVehicles);

function setup() {
  const world = new FakeWorld();
  const repo = new InMemoryRepo();
  const fleets = new FakeFleetRepository(fleetLimitOf);
  const warnings: string[] = [];
  const log = { warn: (m: string) => warnings.push(m) };
  return {
    world,
    repo,
    fleets,
    warnings,
    uc: new LimitVehicles(world, repo, fleets, log),
  };
}

describe("LimitVehicles (ADR 0038)", () => {
  it("removes an evicted camper with its decor and gives back no items", () => {
    const { world, repo, uc } = setup();
    const first: FleetEntry = {
      id: asVehicleId("first"),
      kind: "camper",
      owner: asPlayerId("owner"),
    };
    const camper = rebuildVehicle("camper", first.id, 0, [], {
      [CAMPER_SAVED.decor]: JSON.stringify([
        { slot: "stove", item: "percolator" },
      ]),
    });
    expect(camper.cargo()).toEqual(["percolator"]);
    repo.save(camper);
    world.loaded = [first];
    uc.spawned(first);
    uc.spawned({ ...first, id: asVehicleId("second") });
    expect(world.calls).toEqual(["remove:first"]);
    expect(repo.get(first.id)).toBeUndefined();
  });

  it("saves a found list exactly when it contains an unknown vehicle", async () => {
    await fc.assert(
      fc.property(
        fc.shuffledSubarray(ids(SPEC.maxUnownedVehicles), { minLength: 0 }),
        fc.shuffledSubarray(ids(SPEC.maxUnownedVehicles), { minLength: 0 }),
        (known, found) => {
          const { world, fleets, uc } = setup();
          fleets.state = { order: entries(known), evicted: [] };
          world.loaded = entries(found);
          uc.found(entries(found));
          expect(fleets.saves).toBe(
            found.some((id) => !known.includes(id)) ? 1 : 0,
          );
          expect(world.calls).toEqual([]);
          expect(fleets.state.order).toEqual(
            entries([
              ...found.filter((id) => !known.includes(id)).reverse(),
              ...known,
            ]),
          );
        },
      ),
    );
  });

  it("removes exactly the loaded evictions after spawned and found events", async () => {
    const event = fc.record({
      op: fc.constantFrom("spawned", "found", "start"),
      id: fc.integer({ min: 0, max: 20 }),
      loaded: fc.shuffledSubarray(ids(21)),
      found: fc.shuffledSubarray(ids(21)),
    });
    await fc.assert(
      fc.property(
        fc.array(event, { minLength: 1, maxLength: 60 }),
        (events) => {
          const { world, repo, fleets, uc } = setup();
          const model = Fleet.empty(fleetLimitOf);
          for (const step of events) {
            world.loaded = entries(step.loaded);
            for (const vehicle of world.loaded)
              repo.save(createVehicle(vehicle.kind, vehicle.id, 0));
            if (step.op === "spawned") model.admit(entry(`v${step.id}`));
            else
              for (const vehicle of entries(
                step.op === "start" ? step.loaded : step.found,
              )) {
                if (!model.knows(vehicle.id)) model.admitAsOldest(vehicle);
              }
            const removed: string[] = [];
            for (const vehicle of world.loaded) {
              if (model.isEvicted(vehicle.id)) {
                removed.push(vehicle.id);
                model.forget(vehicle.id);
              }
            }
            world.calls.length = 0;
            if (step.op === "spawned") uc.spawned(entry(`v${step.id}`));
            else if (step.op === "start") uc.start();
            else uc.found(entries(step.found));
            expect(world.calls).toEqual(removed.map((id) => `remove:${id}`));
            for (const id of removed)
              expect(repo.get(asVehicleId(id))).toBeUndefined();
            expect(fleets.state).toEqual(model.state());
          }
        },
      ),
    );
  });

  it("removes a rediscovered vehicle after its eviction falls out of tracking", () => {
    const { world, fleets, uc } = setup();
    const cars = ids(SPEC.maxUnownedVehicles + SPEC.maxEvicted + 3);
    const oldest = entry(cars[0] as string);
    for (const id of cars) {
      world.loaded = entries([id]);
      uc.spawned(entry(id));
    }
    const evicted = entries(
      cars.slice(
        cars.length - SPEC.maxUnownedVehicles - SPEC.maxEvicted,
        -SPEC.maxUnownedVehicles,
      ),
    );
    expect(world.calls).toEqual([]);
    expect(fleets.state.order).toEqual(
      entries(cars.slice(-SPEC.maxUnownedVehicles)),
    );
    expect(fleets.state.evicted).toEqual(evicted);
    expect(fleets.load().knows(oldest.id)).toBe(false);
    const tracked = fleets.state.order;

    world.loaded = [...tracked, oldest];
    uc.found([oldest]);

    expect(world.calls).toEqual([`remove:${oldest.id}`]);
    expect(fleets.state.order).toEqual(tracked);
    // Re-evicting it pushes the full list over SPEC.maxEvicted once more, so
    // the oldest remaining eviction falls out of tracking in its place.
    expect(fleets.state.evicted).toEqual(evicted.slice(1));
    expect(fleets.load().knows(oldest.id)).toBe(false);
  });

  it("keeps removing the others and saves the fleet when one removal fails", () => {
    const { world, fleets, warnings, uc } = setup();
    const cars = ids(SPEC.maxUnownedVehicles + 2);
    fleets.state = { order: entries(cars.slice(0, -1)), evicted: [] };
    world.loaded = entries(cars);
    world.failRemoveOn = "v0";
    uc.spawned(entry(cars[cars.length - 1] as string));
    expect(world.calls).toEqual(["remove:v1"]);
    expect(fleets.state.evicted).toEqual(entries(["v0"]));
    expect(warnings.some((w) => w.includes("v0"))).toBe(true);
    expect(warnings.some((w) => w.includes("v1"))).toBe(true);
  });

  it("removes the loaded first boat when its owner spawns a second, leaving other owners and kinds alone", () => {
    const { world, repo, fleets, warnings, uc } = setup();
    const first = {
      id: asVehicleId("first"),
      kind: "sportsboat" as const,
      owner: asPlayerId("a"),
    };
    const second = {
      id: asVehicleId("second"),
      kind: "sportsboat" as const,
      owner: asPlayerId("a"),
    };
    const other = {
      id: asVehicleId("other"),
      kind: "sportsboat" as const,
      owner: asPlayerId("b"),
    };
    const suv = {
      id: asVehicleId("suv"),
      kind: "suv" as const,
      owner: asPlayerId("a"),
    };
    fleets.state = { order: [first, other, suv], evicted: [] };
    world.loaded = [first, other, suv, second];
    for (const e of world.loaded) repo.save(createVehicle(e.kind, e.id, 0));
    uc.spawned(second);
    expect(world.calls).toEqual(["remove:first"]);
    expect(repo.get(first.id)).toBeUndefined();
    for (const e of [other, suv, second]) expect(repo.get(e.id)).toBeDefined();
    expect(fleets.state).toEqual({ order: [other, suv, second], evicted: [] });
    expect(warnings).toEqual(["first: removed, over the limit"]);
  });
});

// A fleet history with owned and unowned groups, evictions and take-backs.
const history = fc
  .array(
    fc.record({
      op: fc.constantFrom("admit", "admitAsOldest", "forget"),
      id: fc.nat(40).map((n) => asVehicleId(`v${n}`)),
      kind: fc.constantFrom(...VEHICLE_KINDS),
      owner: fc
        .option(fc.constantFrom("p0", "p1"), { nil: undefined })
        .map((o) => (o === undefined ? undefined : asPlayerId(o))),
    }),
    { maxLength: 120 },
  )
  .map((steps) => {
    const fleet = Fleet.empty(fleetLimitOf);
    for (const { op, ...entry } of steps) {
      if (op === "forget") fleet.forget(entry.id);
      else fleet[op](entry);
    }
    return fleet.state();
  });

const knownIds = (state: ReturnType<Fleet["state"]>) => [
  ...state.order.map((e) => e.id),
  ...state.evicted.map((e) => e.id),
];

// Fresh ids never appear in a history, whose ids are v0 to v40.
const freshId = fc.nat(40).map((n) => asVehicleId(`fresh${n}`));

const withKnownId = history
  .filter((state) => knownIds(state).length > 0)
  .chain((state) =>
    fc.record({
      state: fc.constant(state),
      id: fc.constantFrom(...knownIds(state)),
    }),
  );

const withAnyId = history.chain((state) =>
  fc.record({
    state: fc.constant(state),
    id:
      knownIds(state).length > 0
        ? fc.oneof(fc.constantFrom(...knownIds(state)), freshId)
        : freshId,
  }),
);

const withOrderEntry = history
  .filter((state) => state.order.length > 0)
  .chain((state) =>
    fc.record({
      state: fc.constant(state),
      entry: fc.constantFrom(...state.order),
    }),
  );

const withTwoKnownIds = history
  .filter((state) => new Set(knownIds(state)).size > 1)
  .chain((state) =>
    fc.record({
      state: fc.constant(state),
      pair: fc
        .tuple(
          fc.constantFrom(...knownIds(state)),
          fc.constantFrom(...knownIds(state)),
        )
        .filter(([id, other]) => id !== other),
    }),
  );

const withEvictionAndOrderEntry = history
  .filter((state) => state.order.length > 0 && state.evicted.length > 0)
  .chain((state) =>
    fc.record({
      state: fc.constant(state),
      entry: fc.constantFrom(...state.order),
    }),
  );

function setupWith(state: ReturnType<Fleet["state"]>) {
  const s = setup();
  s.fleets.state = state;
  s.fleets.saves = 0;
  return s;
}

const forgotten = (state: ReturnType<Fleet["state"]>, id: VehicleId) => {
  const fleet = Fleet.restore(state, fleetLimitOf);
  fleet.forget(id);
  return fleet.state();
};

describe("LimitVehicles removal (ADR 0125)", () => {
  it("forgets a known vehicle removed from a loaded chunk as Fleet.forget does", async () => {
    await fc.assert(
      fc.property(withKnownId, ({ state, id }) => {
        const { world, fleets, uc } = setupWith(state);
        uc.removed(id, true);
        expect(fleets.state).toEqual(forgotten(state, id));
        expect(fleets.saves).toBe(1);
        expect(world.calls).toEqual([]);
      }),
    );
  });

  it("keeps the fleet when a vehicle that did not die is removed from an unloaded chunk", async () => {
    await fc.assert(
      fc.property(withAnyId, ({ state, id }) => {
        const { fleets, uc } = setupWith(state);
        uc.removed(id, false);
        expect(fleets.state).toEqual(state);
        expect(fleets.saves).toBe(0);
      }),
    );
  });

  it("forgets a known vehicle that died before its removal even when the chunk read says unloaded", async () => {
    await fc.assert(
      fc.property(withKnownId, ({ state, id }) => {
        const { fleets, uc } = setupWith(state);
        uc.died(id);
        uc.removed(id, false);
        expect(fleets.state).toEqual(forgotten(state, id));
        expect(fleets.saves).toBe(1);
      }),
    );
  });

  it("changes nothing on a death alone, nor on the unloaded removal of another known vehicle", async () => {
    await fc.assert(
      fc.property(withTwoKnownIds, ({ state, pair: [id, other] }) => {
        const { fleets, uc } = setupWith(state);
        uc.died(id);
        expect(fleets.state).toEqual(state);
        expect(fleets.saves).toBe(0);
        uc.removed(other, false);
        expect(fleets.state).toEqual(state);
        expect(fleets.saves).toBe(0);
      }),
    );
  });

  it("retries the loaded evicted vehicles when it forgets a removed one", async () => {
    await fc.assert(
      fc.property(withEvictionAndOrderEntry, ({ state, entry }) => {
        const { world, fleets, uc } = setupWith(state);
        world.loaded = state.evicted.map(({ id }) => ({ id, kind: "suv" }));
        const fleet = Fleet.restore(state, fleetLimitOf);
        fleet.forget(entry.id);
        const retried = state.evicted
          .map((e) => e.id)
          .filter((id) => fleet.isEvicted(id));
        for (const id of retried) fleet.forget(id);
        uc.removed(entry.id, true);
        expect(world.calls).toEqual(retried.map((id) => `remove:${id}`));
        expect(fleets.state).toEqual(fleet.state());
        expect(fleets.saves).toBe(1);
      }),
    );
  });

  it("uses a death record for one removal only", async () => {
    await fc.assert(
      fc.property(withOrderEntry, ({ state, entry }) => {
        const { fleets, uc } = setupWith(state);
        uc.died(entry.id);
        uc.removed(entry.id, true);
        uc.found([entry]);
        const readmitted = fleets.state;
        const saves = fleets.saves;
        uc.removed(entry.id, false);
        expect(fleets.state).toEqual(readmitted);
        expect(fleets.saves).toBe(saves);
      }),
    );
  });

  it("does not record the death of a vehicle the fleet does not know", async () => {
    await fc.assert(
      fc.property(history, freshId, (state, id) => {
        const { fleets, uc } = setupWith(state);
        const entry: FleetEntry = { id, kind: "suv" };
        uc.died(id);
        uc.found([entry]);
        const admitted = fleets.state;
        const saves = fleets.saves;
        uc.removed(id, false);
        expect(fleets.state).toEqual(admitted);
        expect(fleets.saves).toBe(saves);
      }),
    );
  });

  it("ignores the removal of a vehicle the fleet does not know", async () => {
    await fc.assert(
      fc.property(
        history,
        freshId,
        fc.boolean(),
        fc.boolean(),
        (state, id, chunkLoaded, died) => {
          const { world, fleets, uc } = setupWith(state);
          if (died) uc.died(id);
          uc.removed(id, chunkLoaded);
          expect(fleets.state).toEqual(state);
          expect(fleets.saves).toBe(0);
          expect(world.calls).toEqual([]);
        },
      ),
    );
  });

  it("forgets a vehicle once when its removal arrives twice", async () => {
    await fc.assert(
      fc.property(withKnownId, ({ state, id }) => {
        const { fleets, uc } = setupWith(state);
        uc.removed(id, true);
        uc.removed(id, true);
        expect(fleets.state).toEqual(forgotten(state, id));
        expect(fleets.saves).toBe(1);
      }),
    );
  });

  it("keeps the place of a vehicle whose chunk unloaded when it loads again", async () => {
    await fc.assert(
      fc.property(withOrderEntry, ({ state, entry }) => {
        const { fleets, uc } = setupWith(state);
        uc.removed(entry.id, false);
        uc.found([entry]);
        expect(fleets.state).toEqual(state);
      }),
    );
  });

  it("changes nothing on the removal event of a vehicle broken by hand or evicted", async () => {
    await fc.assert(
      fc.property(withKnownId, ({ state, id }) => {
        const { world, repo, fleets, uc } = setupWith(state);
        const fleet = fleets.load();
        retireVehicle(world, repo, fleet, id);
        fleets.save(fleet);
        const retired = fleets.state;
        uc.removed(id, true);
        expect(fleets.state).toEqual(retired);
        expect(fleets.saves).toBe(1);
      }),
    );

    const { world, repo, fleets, uc } = setup();
    fleets.state = { order: entries(full), evicted: [] };
    repo.save(createVehicle("suv", asVehicleId("v0"), 0));
    world.loaded = entries([...full, "new"]);
    uc.spawned(entry("new"));
    const evicted = fleets.state;
    const saves = fleets.saves;
    uc.removed(asVehicleId("v0"), true);
    expect(fleets.state).toEqual(evicted);
    expect(fleets.saves).toBe(saves);
  });

  it("frees the slot of an SUV killed in a full unowned group and takes back the latest eviction", () => {
    const { world, fleets, uc } = setup();
    fleets.state = { order: entries(full), evicted: [] };
    uc.spawned(entry("new"));
    expect(fleets.state.evicted).toEqual(entries(["v0"]));
    expect(world.calls).toEqual([]);

    uc.died(asVehicleId("v5"));
    uc.removed(asVehicleId("v5"), false);
    expect(fleets.state.evicted).toEqual([]);
    expect(fleets.state.order).toEqual(
      entries(["v0", ...full.slice(1).filter((id) => id !== "v5"), "new"]),
    );
  });
});
