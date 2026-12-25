import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  NEW_OCCUPANT_WATCH,
  type OccupantSighting,
  type OccupantWatch,
  watchOccupant,
} from "../../../../src/domain/camp/roofTent/occupantWatch";
import { ROOF_TENT_SPEC } from "../../../../src/domain/camp/spec";

const { entryGraceTicks, concealRefreshTicks } = ROOF_TENT_SPEC;
const sighting = fc.record({
  recorded: fc.constant(true),
  online: fc.constant(true),
  sneaking: fc.boolean(),
  seated: fc.constantFrom(true, false, undefined),
});

function* steps(sequence: readonly OccupantSighting[]) {
  let watch: OccupantWatch = NEW_OCCUPANT_WATCH;
  for (const seen of sequence) {
    const result = watchOccupant(watch, seen);
    yield { seen, ...result };
    if (!result.watch) return;
    watch = result.watch;
  }
}

const state = fc.record({
  released: fc.boolean(),
  trackedTicks: fc.nat(),
});

it("drops a lost claim regardless of player and seat state", async () => {
  await fc.assert(
    fc.property(
      fc.array(sighting),
      sighting,
      fc.boolean(),
      (prefix, last, online) => {
        const sequence = [
          ...prefix.map((seen) => ({ ...seen, sneaking: false, seated: true })),
          { ...last, recorded: false, online },
        ];
        for (const { seen, effect, watch } of steps(sequence)) {
          expect(effect === "drop").toBe(!seen.recorded);
          expect(watch === undefined).toBe(!seen.recorded);
        }
      },
    ),
  );
});

it("leaves on the first offline sighting of a recorded occupant", async () => {
  await fc.assert(
    fc.property(state, sighting, (watch, seen) => {
      expect(watchOccupant(watch, { ...seen, online: false })).toEqual({
        effect: "leave",
        watch: undefined,
      });
    }),
  );
});

it("requires an online release before a sneak exit, even while unloaded", async () => {
  await fc.assert(
    fc.property(fc.array(sighting), (samples) => {
      const sequence = samples.map((seen) => ({
        ...seen,
        seated: seen.seated || undefined,
      }));
      let released = false;
      for (const { seen, watch, effect } of steps(sequence)) {
        const exit = seen.sneaking && released;
        expect(effect === "leave").toBe(exit);
        expect(watch === undefined).toBe(exit);
        if (!seen.sneaking) released = true;
        if (watch) expect(watch.released).toBe(released);
      }
    }),
  );
});

it("pauses while unloaded and refreshes concealment on loaded seat ticks", async () => {
  await fc.assert(
    fc.property(
      fc.array(fc.boolean(), { minLength: 5 * concealRefreshTicks }),
      (loaded) => {
        const sequence = loaded.map((present) => ({
          recorded: true,
          online: true,
          sneaking: false,
          seated: present || undefined,
        }));
        let tracked = 0;
        for (const { seen, watch, effect } of steps(sequence)) {
          const refresh = seen.seated && tracked % concealRefreshTicks === 0;
          expect(effect).toBe(refresh ? "conceal" : "none");
          if (seen.seated) tracked++;
          expect(watch?.trackedTicks).toBe(tracked);
        }
      },
    ),
  );
});

it("bounds re-seating by loaded entry ticks even with latched sneak", async () => {
  await fc.assert(
    fc.property(fc.array(sighting), (samples) => {
      const dismounted = {
        recorded: true,
        online: true,
        sneaking: true,
        seated: false,
      };
      const sequence = [
        ...samples.map((seen) => ({ ...seen, sneaking: true })),
        ...Array<OccupantSighting>(entryGraceTicks + 1).fill(dismounted),
      ];
      let tracked = 0;
      let reseats = 0;
      for (const { seen, watch, effect } of steps(sequence)) {
        const unseated = seen.seated === false;
        expect(effect === "reseat").toBe(unseated && tracked < entryGraceTicks);
        expect(effect === "leave").toBe(unseated && tracked >= entryGraceTicks);
        if (effect === "reseat") reseats++;
        if (seen.seated !== undefined) tracked++;
        expect(watch === undefined).toBe(effect === "leave");
        if (watch) expect(watch.trackedTicks).toBe(tracked);
      }
      expect(reseats).toBeLessThanOrEqual(entryGraceTicks);
    }),
  );
});
