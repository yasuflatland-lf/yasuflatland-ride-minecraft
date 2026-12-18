import fc from "fast-check";
import { expect, it, vi } from "vitest";
import { WarpTo } from "../../../src/application/warp/warpTo";
import { cellOf, sameCell } from "../../../src/domain/shared/cells";
import {
  chooseLanding,
  landingCandidates,
} from "../../../src/domain/warp/landing";
import { WARP_SPEC } from "../../../src/domain/warp/spec";
import { nether, player, point, setup } from "./fakes";

function warp(e: ReturnType<typeof setup>) {
  return new WarpTo(e.store, e.world, e.feedback, e.ticks);
}

it("teleports two blocks away in the target dimension or falls back above", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.boolean(),
      fc.integer({ min: -100, max: 100 }),
      async (safe, x) => {
        const target = {
          ...point(),
          dimension: nether,
          cell: cellOf({ x, y: 70, z: -3 }),
        };
        const e = setup({ points: [target] });
        const side = { ...target.cell, x: x + 2 };
        if (safe) e.world.standable.add(JSON.stringify([nether, side]));
        await warp(e).run(player, target.id);
        expect(e.world.teleports).toEqual([
          {
            playerId: player,
            dimension: nether,
            feet: safe ? side : { ...target.cell, y: 71 },
          },
        ]);
        expect(e.store.writes).toEqual([]);
        expect(e.ticks.waits).toEqual([]);
      },
    ),
  );
});

it("moves from a blocked top to the open cell beside a far block once it loads", async () => {
  const target = point();
  const e = setup({ points: [target] });
  const top = { ...target.cell, y: target.cell.y + 1 };
  const beside = { ...target.cell, x: target.cell.x + 1 };
  e.world.presences.set(target.id, "unloaded");
  e.ticks.onWait = () => {
    e.world.presences.set(target.id, "present");
    e.world.standable.add(JSON.stringify([target.dimension, beside]));
  };
  await warp(e).run(player, target.id);
  expect(e.world.teleports.map(({ feet }) => feet)).toEqual([top, beside]);
  expect(e.ticks.waits).toEqual([WARP_SPEC.arrivalCheckTicks]);
  expect(e.feedback.failed).toEqual([]);
  expect(e.feedback.gone).toEqual([]);
  expect(e.store.writes).toEqual([]);
});

it("only attempts a second teleport when loading changes the landing", async () => {
  const target = point();
  const top = cellOf({ ...target.cell, y: target.cell.y + 1 });
  await fc.assert(
    fc.asyncProperty(
      fc.subarray([...landingCandidates(target.cell)]),
      fc.boolean(),
      async (standable, secondSucceeds) => {
        const e = setup({ points: [target] });
        e.world.presences.set(target.id, "unloaded");
        e.ticks.onWait = () => {
          e.world.presences.set(target.id, "present");
          e.world.teleportSucceeds = secondSucceeds;
          for (const feet of standable)
            e.world.standable.add(JSON.stringify([target.dimension, feet]));
        };
        await warp(e).run(player, target.id);
        const second = chooseLanding(target.cell, (feet) =>
          standable.some((cell) => sameCell(cell, feet)),
        );
        expect(e.world.teleports.map(({ feet }) => feet)).toEqual(
          sameCell(top, second) ? [top] : [top, second],
        );
        expect(e.feedback.failed).toEqual([]);
        expect(e.feedback.gone).toEqual([]);
        expect(e.store.writes).toEqual([]);
      },
    ),
  );
});

it("skips arrival checks for a loaded block even if another cell opens", async () => {
  const target = point();
  const e = setup({ points: [target] });
  const presence = vi.spyOn(e.world, "presence");
  const beside = { ...target.cell, x: target.cell.x + 1 };
  const teleport = e.world.teleport.bind(e.world);
  e.world.teleport = (...args) => {
    const result = teleport(...args);
    e.world.standable.add(JSON.stringify([target.dimension, beside]));
    return result;
  };
  await warp(e).run(player, target.id);
  expect(presence).toHaveBeenCalledTimes(1);
  expect(e.ticks.waits).toEqual([]);
  expect(e.world.teleports).toHaveLength(1);
});

it("waits for an unverified arrival then removes only the gone point", async () => {
  const target = point();
  const e = setup({ points: [target] });
  e.world.presences.set(target.id, "unloaded");
  e.ticks.onWait = () => {
    if (e.ticks.waits.length === 2) {
      e.world.presences.set(target.id, "gone");
      e.store.registry = { points: [target, point(1)] };
    }
  };
  await warp(e).run(player, target.id);
  expect(e.world.teleports).toHaveLength(1);
  expect(e.ticks.waits).toEqual([
    WARP_SPEC.arrivalCheckTicks,
    WARP_SPEC.arrivalCheckTicks,
  ]);
  expect(e.store.registry?.points).toEqual([point(1)]);
  expect(e.feedback.gone).toEqual([{ playerId: player, point: target }]);
});

it("keeps an unverified point when it loads present or reaches the deadline", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.integer({
        min: 1,
        max: WARP_SPEC.arrivalCheckMaxTicks / WARP_SPEC.arrivalCheckTicks + 1,
      }),
      async (loadAfter) => {
        const target = point();
        const e = setup({ points: [target] });
        e.world.presences.set(target.id, "unloaded");
        e.ticks.onWait = () => {
          if (e.ticks.waits.length === loadAfter)
            e.world.presences.set(target.id, "present");
        };
        await warp(e).run(player, target.id);
        expect(e.world.teleports).toHaveLength(1);
        expect(e.ticks.waits.reduce((sum, ticks) => sum + ticks, 0)).toBe(
          Math.min(
            loadAfter * WARP_SPEC.arrivalCheckTicks,
            WARP_SPEC.arrivalCheckMaxTicks,
          ),
        );
        expect(e.store.writes).toEqual([]);
        expect(e.store.registry?.points).toEqual([target]);
        expect(e.feedback.gone).toEqual([]);
      },
    ),
  );
});

it("checks a gone block at the arrival deadline", async () => {
  const target = point();
  const e = setup({ points: [target] });
  e.world.presences.set(target.id, "unloaded");
  e.ticks.onWait = () => {
    if (
      e.ticks.waits.reduce((sum, ticks) => sum + ticks, 0) ===
      WARP_SPEC.arrivalCheckMaxTicks
    )
      e.world.presences.set(target.id, "gone");
  };
  await warp(e).run(player, target.id);
  expect(e.world.teleports).toHaveLength(1);
  expect(e.store.registry?.points).toEqual([]);
  expect(e.feedback.gone).toEqual([{ playerId: player, point: target }]);
});

it("reports teleport failure without waiting or changing the registry", async () => {
  const target = point();
  const e = setup({ points: [target] });
  e.world.presences.set(target.id, "unloaded");
  e.world.teleportSucceeds = false;
  await warp(e).run(player, target.id);
  expect(e.feedback.failed).toEqual([player]);
  expect(e.ticks.waits).toEqual([]);
  expect(e.store.writes).toEqual([]);
});

it("rejects a point already known to be gone before teleporting", async () => {
  const target = point();
  const e = setup({ points: [target] });
  e.world.presences.set(target.id, "gone");
  await warp(e).run(player, target.id);
  expect(e.world.teleports).toEqual([]);
  expect(e.store.registry?.points).toEqual([]);
  expect(e.feedback.gone).toEqual([{ playerId: player, point: target }]);
});

it("never writes a registry that becomes unreadable during arrival", async () => {
  const target = point();
  const e = setup({ points: [target] });
  e.world.presences.set(target.id, "unloaded");
  e.ticks.onWait = () => {
    e.store.registry = undefined;
    e.world.presences.set(target.id, "gone");
  };
  await warp(e).run(player, target.id);
  expect(e.store.writes).toEqual([]);
  expect(e.feedback.unreadable).toEqual([player]);
});
