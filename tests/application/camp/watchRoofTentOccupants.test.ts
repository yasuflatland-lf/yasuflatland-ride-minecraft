import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { LeaveRoofTent } from "../../../src/application/camp/leaveRoofTent";
import { WatchRoofTentOccupants } from "../../../src/application/camp/watchRoofTentOccupants";
import { asRoofTentId, type RoofTentId } from "../../../src/domain/camp/ids";
import { ROOF_TENT_SPEC } from "../../../src/domain/camp/spec";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { FakeRoofTentOccupantWorld } from "./fakeRoofTentOccupantWorld";

const player = asPlayerId("p");
const a = asRoofTentId("a"),
  b = asRoofTentId("b");

function setup(loaded: RoofTentId[] = []) {
  const world = new FakeRoofTentOccupantWorld();
  const leave = new LeaveRoofTent(world);
  const execute = vi.spyOn(leave, "execute");
  const flags = { online: true, sneaking: true };
  const watch = new WatchRoofTentOccupants(
    world,
    leave,
    { isOnline: () => flags.online, isSneaking: () => flags.sneaking },
    () => loaded,
  );
  return { watch, world, flags, execute };
}

it("scans immediately and at the restore interval", () => {
  const { watch, world } = setup([a]);
  watch.tick();
  expect(world.syncCeiling).toHaveBeenCalledExactlyOnceWith(a);
  for (let i = 1; i < ROOF_TENT_SPEC.restoreScanTicks; i++) watch.tick();
  expect(world.syncCeiling).toHaveBeenCalledOnce();
  watch.tick();
  expect(world.syncCeiling).toHaveBeenCalledTimes(2);
});

it("ignores an untracked departure even with a saved record", () => {
  const { watch, world, execute } = setup();
  world.occupants.set(a, player);
  watch.playerGone(player);
  expect(execute).not.toHaveBeenCalled();
  expect(world.calls).toEqual([]);
});

it("watches only the latest tent and leaves at most once per tracked entry", async () => {
  const action = fc.constantFrom(
    "trackA",
    "trackB",
    "gone",
    "tick",
    "online",
    "sneaking",
    "seated",
  );
  await fc.assert(
    fc.property(fc.array(action, { minLength: 20 }), (actions) => {
      const { watch, world, flags, execute } = setup();
      let seated = true;
      world.isSeated.mockImplementation(() => seated);
      let active: RoofTentId | undefined;
      for (const step of [
        "trackA",
        "trackB",
        "tick",
        "gone",
        "gone",
        ...actions,
      ]) {
        world.isSeated.mockClear();
        execute.mockClear();
        switch (step) {
          case "trackA":
          case "trackB":
            active = step === "trackA" ? a : b;
            world.occupants.set(active, player);
            watch.track(player, active);
            break;
          case "online":
            flags.online = !flags.online;
            break;
          case "sneaking":
            flags.sneaking = !flags.sneaking;
            break;
          case "seated":
            seated = !seated;
            break;
          case "tick":
            watch.tick();
            expect(world.isSeated.mock.calls).toEqual(
              active ? [[player, active]] : [],
            );
            break;
          case "gone":
            watch.playerGone(player);
            expect(execute.mock.calls.length).toBe(active ? 1 : 0);
            break;
        }
        if (execute.mock.calls.length) {
          expect(active).toBeDefined();
          expect(execute).toHaveBeenCalledExactlyOnceWith({
            playerId: player,
            tentId: active,
          });
          active = undefined;
        }
      }
    }),
  );
});

it("restores exactly one of two records, preferring the ridden tent", async () => {
  await fc.assert(
    fc.property(
      fc.boolean(),
      fc.constantFrom(a, b, undefined),
      fc.constantFrom(a, b, undefined),
      (reverse, ridden, tracked) => {
        const loaded = reverse ? [b, a] : [a, b];
        const { watch, world } = setup(loaded);
        if (tracked) watch.track(player, tracked);
        for (const id of loaded) world.occupants.set(id, player);
        world.isSeated.mockImplementation((_, id) =>
          ridden === undefined ? undefined : id === ridden,
        );
        watch.tick();
        expect(world.occupiedBy(player)).toEqual([
          ridden ?? tracked ?? loaded[0],
        ]);
        expect(world.setOccupant).toHaveBeenCalledOnce();
        watch.playerGone(player);
        expect(world.occupiedBy(player)).toEqual([]);
      },
    ),
  );
});

it("releases a restored offline occupant on the first tick after the scan", () => {
  const { watch, world, flags } = setup([a]);
  world.occupants.set(a, player);
  flags.online = false;
  watch.tick();
  expect(world.calls).toEqual([
    ["placeOutside", player, a],
    ["reveal", player],
    ["setOccupant", a, undefined],
  ]);
  expect(world.occupiedBy(player)).toEqual([]);
});
