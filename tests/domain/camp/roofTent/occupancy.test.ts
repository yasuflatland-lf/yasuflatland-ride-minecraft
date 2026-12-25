import * as fc from "fast-check";
import { expect, it } from "vitest";
import { asRoofTentId } from "../../../../src/domain/camp/ids";
import {
  canEnter,
  chooseExit,
  fallbackExit,
  keptClaim,
  mergeSpawnSetters,
  releasedOnEntry,
  roofTentState,
  withOccupant,
  withoutSpawnSetters,
  withSpawnSetter,
} from "../../../../src/domain/camp/roofTent/occupancy";
import { ROOF_TENT_SPEC } from "../../../../src/domain/camp/spec";
import { cellOf } from "../../../../src/domain/shared/cells";
import { asPlayerId } from "../../../../src/domain/shared/ids";

const tents = fc.string().map(asRoofTentId);

it("releases each other recorded tent once in first-seen order", async () => {
  await fc.assert(
    fc.property(
      tents.chain((entering) =>
        fc.tuple(
          fc.constant(entering),
          fc.array(
            fc.oneof(
              fc.constant(entering),
              tents,
              fc.constantFrom("a", "b").map(asRoofTentId),
            ),
          ),
        ),
      ),
      ([entering, recorded]) => {
        const expected = recorded.filter(
          (id, i) => id !== entering && recorded.indexOf(id) === i,
        );
        expect(releasedOnEntry(entering, recorded)).toEqual(expected);
      },
    ),
  );
});

it("keeps the tracked claim unless the player rides the other tent", async () => {
  await fc.assert(
    fc.property(
      tents,
      tents,
      fc.option(fc.boolean(), { nil: undefined }),
      (tracked, found, riding) => {
        fc.pre(tracked !== found);
        const { keep, release } = keptClaim(tracked, found, riding);
        expect(new Set([keep, release])).toEqual(new Set([tracked, found]));
        expect(keep === found).toBe(riding === true);
      },
    ),
  );
});

const players = fc.string().map(asPlayerId);

it("changes the occupant only on admission or the occupant's own departure", async () => {
  const attempts = fc.record({
    entering: fc.boolean(),
    player: fc.oneof(players, fc.constantFrom("a", "b").map(asPlayerId)),
  });
  await fc.assert(
    fc.property(fc.array(attempts, { minLength: 15 }), (actions) => {
      let state = roofTentState({ exit: cellOf({ x: 0, y: 0, z: 0 }) });
      for (const { entering, player } of actions) {
        const previous = state;
        const before = previous.occupant;
        if (entering) {
          const allowed = canEnter(before, player);
          if (before === undefined || before === player)
            expect(allowed).toBe(true);
          if (allowed) state = withOccupant(state, player);
          expect(state.occupant).toBe(before ?? player);
        } else {
          if (before === player) state = withOccupant(state, undefined);
          expect(state.occupant).not.toBe(player);
          if (before !== player) expect(state.occupant).toBe(before);
        }
        expect(previous.occupant).toBe(before);
        expect(Object.isFrozen(state)).toBe(true);
      }
    }),
  );
});

const cells = fc
  .record({ x: fc.integer(), y: fc.integer(), z: fc.integer() })
  .map(cellOf);

it("adds each setter once in first-seen order and leaves earlier states frozen", async () => {
  await fc.assert(
    fc.property(
      cells,
      players,
      fc.array(players),
      players,
      (exit, occupant, setters, next) => {
        const state = roofTentState({ exit, occupant, spawnSetters: setters });
        const updated = withSpawnSetter(state, next);
        expect(updated.spawnSetters).toEqual([...new Set([...setters, next])]);
        expect(withSpawnSetter(updated, next)).toEqual(updated);
        expect(state.spawnSetters).toEqual([...new Set(setters)]);
        expect(state).toEqual({
          exit,
          occupant,
          spawnSetters: [...new Set(setters)],
        });
        expect(Object.isFrozen(state)).toBe(true);
        expect(Object.isFrozen(state.exit)).toBe(true);
        expect(Object.isFrozen(state.spawnSetters)).toBe(true);
        expect(withOccupant(updated, undefined)).toEqual({
          ...updated,
          occupant: undefined,
        });
        expect(withoutSpawnSetters(updated)).toEqual({
          ...updated,
          spawnSetters: [],
        });
      },
    ),
  );
});

it("merges unique setters, including the legacy setter when present", async () => {
  await fc.assert(
    fc.property(
      fc.array(players),
      fc.option(players, { nil: undefined }),
      (stored, legacy) => {
        const merged = mergeSpawnSetters(stored, legacy);
        expect(merged).toEqual([
          ...new Set(legacy === undefined ? stored : [...stored, legacy]),
        ]);
        if (legacy !== undefined) expect(merged).toContain(legacy);
      },
    ),
  );
});

it("prefers the host exit, then the saved exit, then the fallback", async () => {
  await fc.assert(
    fc.property(cells, cells, cells, (host, saved, fallback) => {
      expect(chooseExit({ host, saved, fallback })).toBe(host);
      expect(chooseExit({ saved, fallback })).toBe(saved);
      expect(chooseExit({ fallback })).toBe(fallback);
    }),
  );
});

it("floors the fallback at the configured distance in the yaw direction", async () => {
  const coordinate = fc.integer({ min: -4000, max: 4000 }).map((n) => n / 4);
  const locations = fc
    .record({ x: coordinate, y: coordinate, z: coordinate })
    .map(cellOf);
  await fc.assert(
    fc.property(
      locations,
      fc.integer({ min: -180, max: 180 }),
      (location, yaw) => {
        const exit = fallbackExit(location, yaw);
        const yawRadians = (yaw * Math.PI) / 180;
        const distance = ROOF_TENT_SPEC.exitFallbackDistance;
        const targetX = location.x - Math.sin(yawRadians) * distance;
        const targetZ = location.z + Math.cos(yawRadians) * distance;
        expect([exit.x, exit.y, exit.z].every(Number.isInteger)).toBe(true);
        expect(exit.y).toBe(Math.floor(location.y));
        expect(targetX - exit.x).toBeGreaterThanOrEqual(0);
        expect(targetZ - exit.z).toBeGreaterThanOrEqual(0);
        expect(targetX - exit.x).toBeLessThan(1);
        expect(targetZ - exit.z).toBeLessThan(1);
      },
    ),
  );
});
