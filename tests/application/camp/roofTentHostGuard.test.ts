import * as fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { RoofTentHostGuard } from "../../../src/application/camp/roofTentHostGuard";
import type { VehicleHostState } from "../../../src/application/shared/ports/vehicleHost";
import { asRoofTentId } from "../../../src/domain/camp/ids";
import { asTableId } from "../../../src/domain/camp/table";
import { asPlayerId, asVehicleId } from "../../../src/domain/shared/ids";
import { FakeRoofTentWorld, PLAYER, PRESENT } from "./fakeRoofTentWorld";

describe("RoofTentHostGuard", () => {
  it("removes known departed hosts in lifecycle order and keeps unknown hosts", async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom("present", "unknown", "removed"),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        (status, driverPresent, moving, owned) => {
          const world = new FakeRoofTentWorld();
          world.hosts.set(asRoofTentId("tent"), {
            kind: "vehicle",
            id: asVehicleId("host"),
          });
          world.ownerOf.mockReturnValue(owned ? PLAYER : undefined);
          const state: VehicleHostState =
            status === "present"
              ? { ...PRESENT, driverPresent, moving }
              : { status };
          const lookup = vi.fn(() => state);
          const guard = new RoofTentHostGuard(
            world,
            lookup,
            { eject: (id) => world.calls.push(`eject:${id}`) },
            { warn: vi.fn() },
          );
          guard.check();
          expect(lookup).toHaveBeenCalledExactlyOnceWith("host");
          const remove =
            status === "removed" ||
            (status === "present" && (driverPresent || moving));
          expect(world.itemReturnOf.mock.calls).toEqual(
            remove ? [["tent", owned ? PLAYER : undefined]] : [],
          );
          const owner = owned ? PLAYER : "drop";
          expect(world.calls).toEqual(
            remove ? ["eject:tent", "remove:tent", `return:tent:${owner}`] : [],
          );
        },
      ),
    );
  });

  it("checks every loaded vehicle tent and skips other host kinds", () => {
    const world = new FakeRoofTentWorld();
    world.hosts.set(asRoofTentId("ground"), { kind: "ground" });
    world.hosts.set(asRoofTentId("table"), {
      kind: "top",
      hostType: "camp_table",
      id: asTableId("table"),
      at: { x: 0, z: 0 },
    });
    world.hosts.set(asRoofTentId("first"), {
      kind: "vehicle",
      id: asVehicleId("a"),
    });
    world.hosts.set(asRoofTentId("second"), {
      kind: "vehicle",
      id: asVehicleId("b"),
    });
    const lookup = vi.fn(() => ({ status: "removed" as const }));
    new RoofTentHostGuard(
      world,
      lookup,
      { eject: vi.fn() },
      { warn: vi.fn() },
    ).check();
    expect(lookup.mock.calls).toEqual([["a"], ["b"]]);
    expect(world.loaded()).toEqual(["ground", "table"]);
  });

  it("isolates failed removals and returns exactly one item per removed tent", async () => {
    await fc.assert(
      fc.property(fc.array(fc.boolean()), (failures) => {
        const world = new FakeRoofTentWorld();
        const ids = failures.map((_, index) => asRoofTentId(`${index}`));
        const failing = new Set(ids.filter((_, index) => failures[index]));
        for (const id of ids) {
          world.hosts.set(id, {
            kind: "vehicle",
            id: asVehicleId(`host-${id}`),
          });
        }
        world.ownerOf.mockImplementation((id) => asPlayerId(`owner-${id}`));
        world.remove.mockImplementation((id) => {
          world.calls.push(`remove:${id}`);
          if (failing.has(id)) throw new Error("removal failed");
          world.hosts.delete(id);
        });
        const lookup = vi.fn(() => ({ status: "removed" as const }));
        const log = { warn: vi.fn() };
        const guard = new RoofTentHostGuard(
          world,
          lookup,
          { eject: (id) => world.calls.push(`eject:${id}`) },
          log,
        );

        expect(() => guard.check()).not.toThrow();
        expect(lookup.mock.calls).toEqual(ids.map((id) => [`host-${id}`]));
        expect(world.itemReturnOf.mock.calls).toEqual(
          ids.map((id) => [id, `owner-${id}`]),
        );
        expect(world.calls).toEqual(
          ids.flatMap((id) => [
            `eject:${id}`,
            `remove:${id}`,
            ...(failing.has(id) ? [] : [`return:${id}:owner-${id}`]),
          ]),
        );
        expect(world.loaded()).toEqual([...failing]);
        expect(log.warn.mock.calls).toEqual(
          [...failing].map((id) => [`roof tent ${id}: Error: removal failed`]),
        );
      }),
    );
  });

  it("logs a failed loaded-tent lookup without throwing", () => {
    const world = new FakeRoofTentWorld();
    vi.spyOn(world, "loaded").mockImplementation(() => {
      throw new Error("lookup failed");
    });
    const log = { warn: vi.fn() };
    const guard = new RoofTentHostGuard(
      world,
      vi.fn(),
      { eject: vi.fn() },
      log,
    );
    expect(() => guard.check()).not.toThrow();
    expect(log.warn).toHaveBeenCalledExactlyOnceWith(
      "load roof tents: Error: lookup failed",
    );
  });
});
