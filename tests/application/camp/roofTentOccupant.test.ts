import * as fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { EnterRoofTent } from "../../../src/application/camp/enterRoofTent";
import { LeaveRoofTent } from "../../../src/application/camp/leaveRoofTent";
import { RoofTentHostGuard } from "../../../src/application/camp/roofTentHostGuard";
import {
  ROOF_TENT_CHOICES,
  RoofTentMenu,
} from "../../../src/application/camp/roofTentMenu";
import { ClearRoofTentSpawn } from "../../../src/application/camp/roofTentRemoved";
import { SleepInRoofTent } from "../../../src/application/camp/sleepInRoofTent";
import type { BedWorld } from "../../../src/application/shared/ports/bed";
import { SleepInBed } from "../../../src/application/shared/sleepInBed";
import { asRoofTentId } from "../../../src/domain/camp/ids";
import {
  asDimensionId,
  asPlayerId,
  asVehicleId,
} from "../../../src/domain/shared/ids";
import { canSleep, SLEEP_MESSAGES } from "../../../src/domain/shared/sleep";
import { otherPlayerId } from "../../support/buildValues";
import { FakeRoofTentOccupantWorld } from "./fakeRoofTentOccupantWorld";
import { FakeRoofTentWorld } from "./fakeRoofTentWorld";

const sleeperId = asPlayerId("sleeper");
const cmd = { playerId: sleeperId, tentId: asRoofTentId("tent") };

function setup(time = 13000) {
  const world = new FakeRoofTentOccupantWorld();
  const bed: BedWorld = {
    timeOfDay: () => time,
    setSpawnPoint: vi.fn(),
    clearSpawnPoint: vi.fn(),
    sleep: vi.fn(),
    showMessage: vi.fn(),
  };
  const sleep = new SleepInRoofTent(world, new SleepInBed(bed));
  const leave = new LeaveRoofTent(world);
  return {
    world,
    bed,
    sleep,
    leave,
    menu: new RoofTentMenu(world, sleep, leave),
  };
}

describe("roof tent occupant", () => {
  it("records a player as the occupant of at most one tent", async () => {
    const size = fc.integer({ min: 2, max: 3 });
    const sequences = fc.tuple(size, size).chain(([players, tents]) =>
      fc.array(
        fc.record({
          entering: fc.boolean(),
          playerId: fc
            .integer({ min: 1, max: players })
            .map((i) => asPlayerId(`player${i}`)),
          tentId: fc
            .integer({ min: 1, max: tents })
            .map((i) => asRoofTentId(`tent${i}`)),
        }),
        { minLength: 10, maxLength: 50 },
      ),
    );
    await fc.assert(
      fc.property(sequences, (steps) => {
        const { world, leave } = setup();
        const enter = new EnterRoofTent(world);
        const held = new Map<typeof sleeperId, typeof cmd.tentId>();
        for (const step of steps) {
          const { playerId, tentId } = step;
          if (step.entering) {
            const allowed =
              held.get(playerId) === tentId ||
              ![...held.values()].includes(tentId);
            const before = new Map(world.occupants);
            expect(enter.execute(step)).toBe(allowed);
            if (allowed) held.set(playerId, tentId);
            else expect(world.occupants).toEqual(before);
          } else {
            leave.execute(step);
            if (held.get(playerId) === tentId) held.delete(playerId);
          }
          expect(world.occupants).toEqual(
            new Map([...held].map(([player, tent]) => [tent, player])),
          );
        }
      }),
    );
  });

  it("switches tents without placing the player outside or revealing them", () => {
    const { world } = setup();
    const enter = new EnterRoofTent(world);
    const second = asRoofTentId("second");
    enter.execute(cmd);
    enter.execute({ playerId: sleeperId, tentId: second });
    expect(world.occupantOf(cmd.tentId)).toBeUndefined();
    expect(world.occupantOf(second)).toBe(sleeperId);
    expect(world.placeOutside).not.toHaveBeenCalled();
    expect(world.reveal).not.toHaveBeenCalled();
  });

  it("enters an empty tent, permits the same player, and refuses a second player", () => {
    const { world } = setup();
    const enter = new EnterRoofTent(world);
    expect(enter.execute(cmd)).toBe(true);
    expect(enter.execute(cmd)).toBe(true);
    expect(enter.execute({ ...cmd, playerId: otherPlayerId })).toBe(false);
    expect(world.occupantOf(cmd.tentId)).toBe(sleeperId);
    expect(world.moveInside.mock.calls).toEqual([
      [sleeperId, cmd.tentId],
      [sleeperId, cmd.tentId],
    ]);
    expect(world.conceal.mock.calls).toEqual([[sleeperId], [sleeperId]]);
    expect(world.showMessage).toHaveBeenCalledExactlyOnceWith(
      otherPlayerId,
      "tent_occupied",
    );
  });

  it("places the occupant outside before clearing occupancy, and ignores other players or an empty tent", () => {
    const { world, leave } = setup();
    world.occupants.set(cmd.tentId, sleeperId);
    leave.execute({ ...cmd, playerId: otherPlayerId });
    expect(world.calls).toEqual([]);
    leave.execute(cmd);
    leave.eject(cmd.tentId);
    expect(world.calls).toEqual([
      ["placeOutside", sleeperId, cmd.tentId],
      ["reveal", sleeperId],
      ["setOccupant", cmd.tentId, undefined],
    ]);
    expect(world.occupantOf(cmd.tentId)).toBeUndefined();
  });

  it("sets spawn before sleeping or the daytime message and records it while keeping the player inside", async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: 23999 }), (time) => {
        const { world, bed, menu, leave } = setup(time);
        vi.spyOn(leave, "execute");
        world.occupants.set(cmd.tentId, sleeperId);
        menu.choose(cmd, "sleep");
        expect(bed.setSpawnPoint).toHaveBeenCalledExactlyOnceWith(
          sleeperId,
          world.dimensionOf(cmd.tentId),
          world.spawnCellOf(cmd.tentId),
        );
        expect(world.spawnSetters(cmd.tentId)).toEqual([sleeperId]);
        expect(world.occupantOf(cmd.tentId)).toBe(sleeperId);
        expect(world.placeOutside).not.toHaveBeenCalled();
        expect(leave.execute).not.toHaveBeenCalled();
        if (canSleep(time)) {
          expect(bed.sleep).toHaveBeenCalledExactlyOnceWith(sleeperId);
          expect(bed.showMessage).not.toHaveBeenCalled();
        } else {
          expect(bed.sleep).not.toHaveBeenCalled();
          expect(bed.showMessage).toHaveBeenCalledExactlyOnceWith(
            sleeperId,
            SLEEP_MESSAGES.nightOnly,
          );
        }
        expect(
          vi.mocked(bed.setSpawnPoint).mock.invocationCallOrder[0],
        ).toBeLessThan(world.addSpawnSetter.mock.invocationCallOrder[0] ?? 0);
      }),
    );
  });

  it("sleeps after the occupant leaves while the form is open", () => {
    const { world, bed, menu, leave } = setup();
    world.occupants.set(cmd.tentId, sleeperId);
    leave.execute(cmd);
    world.placeOutside.mockClear();
    const leaveSpy = vi.spyOn(leave, "execute");
    menu.choose(cmd, "sleep");
    expect(bed.setSpawnPoint).toHaveBeenCalledExactlyOnceWith(
      sleeperId,
      world.dimensionOf(cmd.tentId),
      world.spawnCellOf(cmd.tentId),
    );
    expect(bed.sleep).toHaveBeenCalledExactlyOnceWith(sleeperId);
    expect(world.spawnSetters(cmd.tentId)).toEqual([sleeperId]);
    expect(world.occupantOf(cmd.tentId)).toBeUndefined();
    expect(world.placeOutside).not.toHaveBeenCalled();
    expect(leaveSpy).not.toHaveBeenCalled();
  });

  it("records nothing outside the overworld", async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom("minecraft:nether", "minecraft:the_end"),
        (dimension) => {
          const { world, bed, sleep } = setup();
          world.dimensionOf.mockReturnValue(asDimensionId(dimension));
          expect(sleep.execute(cmd)).toBe(false);
          expect(bed.setSpawnPoint).not.toHaveBeenCalled();
          expect(bed.sleep).not.toHaveBeenCalled();
          expect(world.addSpawnSetter).not.toHaveBeenCalled();
        },
      ),
    );
  });

  it("requests clearing the recorded setters and forgets only this tent", () => {
    const { world, bed } = setup();
    world.spawns.set(cmd.tentId, [sleeperId]);
    world.spawns.set(asRoofTentId("another-tent"), [otherPlayerId]);
    const removed = new ClearRoofTentSpawn(world, bed, { warn: vi.fn() });
    removed.removed(cmd.tentId);
    removed.removed(cmd.tentId);
    removed.removed(asRoofTentId("unused"));
    expect(bed.clearSpawnPoint).toHaveBeenCalledExactlyOnceWith(
      sleeperId,
      world.dimensionOf(cmd.tentId),
      world.spawnCellOf(cmd.tentId),
    );
    expect(world.spawnSetters(cmd.tentId)).toEqual([]);
    expect(world.spawnSetters(asRoofTentId("another-tent"))).toEqual([
      otherPlayerId,
    ]);
    expect(world.clearSpawnSetters).toHaveBeenCalledWith(cmd.tentId);
  });

  it("releases every matching setter and preserves overwritten spawn points", async () => {
    await fc.assert(
      fc.property(
        fc
          .uniqueArray(fc.string())
          .chain((ids) => fc.tuple(fc.constant(ids), fc.subarray(ids))),
        ([ids, overwritten]) => {
          const { world, bed } = setup();
          const setters = ids.map(asPlayerId);
          const dimension = world.dimensionOf(cmd.tentId);
          const cell = world.spawnCellOf(cmd.tentId);
          const elsewhere = { x: cell.x + 1, y: cell.y, z: cell.z };
          const current = new Map(
            setters.map((id) => [
              id,
              {
                dimension,
                cell: overwritten.includes(id) ? elsewhere : cell,
              },
            ]),
          );
          world.spawns.set(cmd.tentId, setters);
          vi.mocked(bed.clearSpawnPoint).mockImplementation(
            (id, dimension, cell) => {
              const spawn = current.get(id);
              if (
                spawn?.dimension === dimension &&
                spawn.cell.x === cell.x &&
                spawn.cell.y === cell.y &&
                spawn.cell.z === cell.z
              )
                current.delete(id);
            },
          );
          new ClearRoofTentSpawn(world, bed, { warn: vi.fn() }).removed(
            cmd.tentId,
          );
          for (const id of setters) {
            expect(current.get(id)).toEqual(
              overwritten.includes(id)
                ? { dimension, cell: elsewhere }
                : undefined,
            );
          }
          expect(bed.clearSpawnPoint).toHaveBeenCalledTimes(setters.length);
          expect(world.spawnSetters(cmd.tentId)).toEqual([]);
          expect(world.clearSpawnSetters).toHaveBeenCalledTimes(
            setters.length === 0 ? 0 : 1,
          );
        },
      ),
    );
  });

  it("continues clearing after a failure, logs a warning, and forgets all setters", () => {
    const { world, bed } = setup();
    const log = { warn: vi.fn() };
    world.spawns.set(cmd.tentId, [sleeperId, otherPlayerId]);
    vi.mocked(bed.clearSpawnPoint).mockImplementationOnce(() => {
      throw new Error("unavailable");
    });
    new ClearRoofTentSpawn(world, bed, log).removed(cmd.tentId);
    expect(vi.mocked(bed.clearSpawnPoint).mock.calls.map(([id]) => id)).toEqual(
      [sleeperId, otherPlayerId],
    );
    expect(log.warn).toHaveBeenCalledExactlyOnceWith(
      `Roof tent ${cmd.tentId} spawn cleanup for ${sleeperId}: Error: unavailable`,
    );
    expect(world.clearSpawnSetters).toHaveBeenCalledExactlyOnceWith(cmd.tentId);
    expect(world.spawnSetters(cmd.tentId)).toEqual([]);
  });

  it("adds every sleeper while ignoring duplicate sleep requests", () => {
    const { world, sleep } = setup();
    sleep.execute(cmd);
    sleep.execute({ ...cmd, playerId: otherPlayerId });
    sleep.execute(cmd);
    expect(world.spawnSetters(cmd.tentId)).toEqual([sleeperId, otherPlayerId]);
  });

  it("dispatches the occupant's menu choices and ignores other players", () => {
    const { world, bed, menu } = setup();
    menu.choose(cmd, "exit");
    world.occupants.set(cmd.tentId, otherPlayerId);
    for (const choice of ROOF_TENT_CHOICES) menu.choose(cmd, choice);
    expect(bed.sleep).not.toHaveBeenCalled();
    expect(bed.setSpawnPoint).not.toHaveBeenCalled();
    expect(world.addSpawnSetter).not.toHaveBeenCalled();
    expect(world.placeOutside).not.toHaveBeenCalled();
    world.occupants.set(cmd.tentId, sleeperId);
    menu.choose(cmd, "sleep");
    expect(bed.sleep).toHaveBeenCalledExactlyOnceWith(sleeperId);
    menu.choose(cmd, "exit");
    expect(world.occupantOf(cmd.tentId)).toBeUndefined();
    expect(world.placeOutside).toHaveBeenCalledExactlyOnceWith(
      sleeperId,
      cmd.tentId,
    );
  });

  it("ejects the occupant before the host guard removes the tent", () => {
    const { world, leave } = setup();
    const tents = new FakeRoofTentWorld();
    tents.hosts.set(cmd.tentId, { kind: "vehicle", id: asVehicleId("host") });
    world.occupants.set(cmd.tentId, sleeperId);
    new RoofTentHostGuard(tents, () => ({ status: "removed" }), leave, {
      warn: vi.fn(),
    }).check();
    expect(world.calls).toEqual([
      ["placeOutside", sleeperId, cmd.tentId],
      ["reveal", sleeperId],
      ["setOccupant", cmd.tentId, undefined],
    ]);
    expect(world.occupantOf(cmd.tentId)).toBeUndefined();
    expect(world.placeOutside).toHaveBeenCalledBefore(tents.itemReturnOf);
    expect(tents.itemReturnOf).toHaveBeenCalledBefore(tents.returnItem);
    expect(tents.itemReturnOf).toHaveBeenCalledBefore(tents.remove);
    expect(tents.remove).toHaveBeenCalledBefore(tents.returnItem);
    expect(world.placeOutside).toHaveBeenCalledBefore(tents.remove);
    expect(tents.remove).toHaveBeenCalledExactlyOnceWith(cmd.tentId);
  });
});
