import * as fc from "fast-check";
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
    fc.property(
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

const { arrivalCheckMaxTicks: deadline, arrivalCheckTicks: interval } =
  WARP_SPEC;

it("a later warp is never undone by an earlier arrival re-check", async () => {
  const start = fc.integer({ min: 0, max: deadline });
  await fc.assert(
    fc.property(
      fc
        .integer({ min: 0, max: 100 })
        .map(point)
        .chain((a) =>
          fc.tuple(
            fc.constant(a),
            fc.subarray(landingCandidates(a.cell).slice(1), { minLength: 1 }),
          ),
        ),
      fc.integer({ min: 101, max: 200 }).map(point),
      start.chain((at) =>
        fc.tuple(fc.constant(at), fc.integer({ min: at, max: deadline })),
      ),
      fc.constantFrom("present" as const, "gone" as const),
      async ([a, standable], destination, [chosenAt, loadedAt], outcome) => {
        const b = { ...destination, dimension: nether };
        const e = setup({ points: [a, b] });
        const action = warp(e);
        e.world.presences.set(a.id, "unloaded");
        const presence = vi.spyOn(e.world, "presence");
        let resume: (() => void) | undefined;
        let due = 0;
        e.ticks.wait = (step) =>
          new Promise<void>((resolve) => {
            due += step;
            resume = resolve;
          });
        const earlier = action.run(player, a.id);
        let later: Promise<void> | undefined;
        for (let tick = 0; tick <= deadline; tick++) {
          if (tick === chosenAt) {
            presence.mockClear();
            later = action.run(player, b.id);
          }
          if (tick === loadedAt) {
            e.world.presences.set(a.id, outcome);
            for (const feet of standable)
              e.world.standable.add(JSON.stringify([a.dimension, feet]));
          }
          if (tick === due) {
            resume?.();
            await Promise.resolve();
          }
        }
        await Promise.all([earlier, later]);
        expect(e.world.teleports.slice(1)).toEqual([
          {
            playerId: player,
            dimension: b.dimension,
            feet: chooseLanding(b.cell, () => false),
          },
        ]);
        expect(presence).not.toHaveBeenCalledWith(a);
        expect(e.store.registry?.points).toEqual([a, b]);
        expect(e.store.writes).toEqual([]);
        expect(e.feedback.gone).toEqual([]);
      },
    ),
  );
});

it("arrival at a gone or never-loaded point lands on the chosen cell", async () => {
  const target = point();
  const top = cellOf({ ...target.cell, y: target.cell.y + 1 });
  await fc.assert(
    fc.property(
      fc.subarray([...landingCandidates(target.cell)]),
      fc.integer({ min: 0, max: deadline / interval }),
      fc.boolean(),
      async (standable, step, secondSucceeds) => {
        const second = chooseLanding(target.cell, (feet) =>
          standable.some((cell) => sameCell(cell, feet)),
        );
        for (const outcome of ["gone", "unloaded", "present"] as const) {
          const e = setup({ points: [target] });
          e.world.presences.set(target.id, "unloaded");
          const presence = e.world.presence.bind(e.world);
          e.world.presence = (point) => {
            if (e.world.teleports.length && e.ticks.waits.length >= step) {
              e.world.teleportSucceeds = secondSucceeds;
              for (const feet of standable)
                e.world.standable.add(JSON.stringify([target.dimension, feet]));
              return outcome;
            }
            return presence(point);
          };
          await warp(e).run(player, target.id);
          expect(e.world.teleports.map(({ feet }) => feet)).toEqual(
            sameCell(top, second) ? [top] : [top, second],
          );
          expect(e.feedback.failed).toEqual([]);
          expect(e.feedback.gone).toEqual(
            outcome === "gone" ? [{ playerId: player, point: target }] : [],
          );
          expect(e.store.registry?.points).toEqual(
            outcome === "gone" ? [] : [target],
          );
        }
      },
    ),
  );
});

it("releases the latest run after a thrown load and a successful retry", async () => {
  const target = point();
  const e = setup({ points: [target] });
  const action = warp(e);
  // biome-ignore lint/complexity/useLiteralKeys: A retry alone cannot detect a leaked private entry.
  const latest = action["latest"];
  vi.spyOn(e.store, "load").mockImplementationOnce(() => {
    throw new Error("load failed");
  });
  await expect(action.run(player, target.id)).rejects.toThrow("load failed");
  expect(latest.has(player)).toBe(false);
  await action.run(player, target.id);
  expect(e.world.teleports).toHaveLength(1);
  expect(latest.has(player)).toBe(false);
});

it("cancels the pending check even when the next selection fails", async () => {
  const target = point();
  const e = setup({ points: [target] });
  const action = warp(e);
  e.world.presences.set(target.id, "unloaded");
  const earlier = action.run(player, target.id);
  e.world.presences.set(target.id, "gone");
  await action.run(player, point(1).id);
  await earlier;
  expect(e.store.writes).toEqual([]);
  expect(e.feedback.gone).toEqual([]);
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
  const side = { ...target.cell, x: target.cell.x + 1 };
  e.ticks.onWait = () => {
    e.world.standable.add(JSON.stringify([target.dimension, side]));
    if (e.ticks.waits.length === 2) {
      e.world.presences.set(target.id, "gone");
      e.store.registry = { points: [target, point(1)] };
    }
  };
  await warp(e).run(player, target.id);
  expect(e.world.teleports.map(({ feet }) => feet)).toEqual([
    { ...target.cell, y: target.cell.y + 1 },
    side,
  ]);
  expect(e.ticks.waits).toEqual([
    WARP_SPEC.arrivalCheckTicks,
    WARP_SPEC.arrivalCheckTicks,
  ]);
  expect(e.store.registry?.points).toEqual([point(1)]);
  expect(e.feedback.gone).toEqual([{ playerId: player, point: target }]);
});

it("keeps an unverified point when it loads present or reaches the deadline", async () => {
  await fc.assert(
    fc.property(
      fc.integer({
        min: 1,
        max: WARP_SPEC.arrivalCheckMaxTicks / WARP_SPEC.arrivalCheckTicks + 1,
      }),
      async (loadAfter) => {
        const target = point();
        const e = setup({ points: [target] });
        e.world.presences.set(target.id, "unloaded");
        const side = { ...target.cell, x: target.cell.x + 1 };
        e.ticks.onWait = () => {
          e.world.standable.add(JSON.stringify([target.dimension, side]));
          if (e.ticks.waits.length === loadAfter)
            e.world.presences.set(target.id, "present");
        };
        await warp(e).run(player, target.id);
        expect(e.world.teleports.map(({ feet }) => feet)).toEqual([
          { ...target.cell, y: target.cell.y + 1 },
          side,
        ]);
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
  const side = { ...target.cell, x: target.cell.x + 1 };
  e.ticks.onWait = () => {
    e.world.standable.add(JSON.stringify([target.dimension, side]));
    if (
      e.ticks.waits.reduce((sum, ticks) => sum + ticks, 0) ===
      WARP_SPEC.arrivalCheckMaxTicks
    )
      e.world.presences.set(target.id, "gone");
  };
  await warp(e).run(player, target.id);
  expect(e.world.teleports.map(({ feet }) => feet)).toEqual([
    { ...target.cell, y: target.cell.y + 1 },
    side,
  ]);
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
