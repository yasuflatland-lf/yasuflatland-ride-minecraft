import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  NEW_OCCUPANT_WATCH,
  type OccupantSighting,
  type OccupantWatch,
  watchOccupant,
} from "../../../../src/domain/camp/roofTent/occupantWatch";
import { ROOF_TENT_SPEC } from "../../../../src/domain/camp/spec";

const { entryGraceTicks, offlineGraceTicks, concealRefreshTicks } =
  ROOF_TENT_SPEC;
const sighting = fc.record({
  recorded: fc.constant(true),
  online: fc.boolean(),
  sneaking: fc.boolean(),
  seated: fc.constantFrom(true, false, undefined),
});

function* steps(sequence: readonly OccupantSighting[]) {
  let watch: OccupantWatch = NEW_OCCUPANT_WATCH;
  for (const seen of sequence) {
    const result = watchOccupant(watch, seen);
    yield { before: watch, seen, ...result };
    if (!result.watch) return;
    watch = result.watch;
  }
}

it("drops a lost claim regardless of player and seat state", async () => {
  await fc.assert(
    fc.property(fc.array(sighting), sighting, (prefix, last) => {
      const sequence = [
        ...prefix.map((seen) => ({ ...seen, sneaking: false, seated: true })),
        { ...last, recorded: false },
      ];
      for (const { seen, effect, watch } of steps(sequence)) {
        expect(effect === "drop").toBe(!seen.recorded);
        expect(watch === undefined).toBe(!seen.recorded);
      }
    }),
  );
});

it("counts only consecutive offline sightings and preserves entry progress", async () => {
  await fc.assert(
    fc.property(
      sighting,
      fc.integer({ min: 1, max: offlineGraceTicks }),
      (sample, absence) => {
        const online = { ...sample, online: true, seated: true };
        const offline = {
          ...sample,
          online: false,
          sneaking: !sample.sneaking,
        };
        const sequence = [
          online,
          ...Array<OccupantSighting>(absence).fill(offline),
          online,
          ...Array<OccupantSighting>(offlineGraceTicks + 1).fill(offline),
        ];
        let consecutive = 0;
        for (const { before, seen, watch, effect } of steps(sequence)) {
          consecutive = seen.online ? 0 : consecutive + 1;
          if (consecutive === offlineGraceTicks + 1) {
            expect(effect).toBe("leave");
            expect(watch).toBeUndefined();
          } else if (seen.online) {
            expect(watch?.offlineTicks).toBe(0);
          } else {
            expect(effect).toBe("none");
            expect(watch).toEqual({ ...before, offlineTicks: consecutive });
          }
        }
        expect(consecutive).toBe(offlineGraceTicks + 1);
      },
    ),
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
        const exit = seen.online && seen.sneaking && released;
        expect(effect === "leave").toBe(exit);
        expect(watch === undefined).toBe(exit);
        if (seen.online && !seen.sneaking) released = true;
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
        const unseated = seen.online && seen.seated === false;
        expect(effect === "reseat").toBe(unseated && tracked < entryGraceTicks);
        expect(effect === "leave").toBe(unseated && tracked >= entryGraceTicks);
        if (effect === "reseat") reseats++;
        if (seen.online && seen.seated !== undefined) tracked++;
        expect(watch === undefined).toBe(effect === "leave");
        if (watch) expect(watch.trackedTicks).toBe(tracked);
      }
      expect(reseats).toBeLessThanOrEqual(entryGraceTicks);
    }),
  );
});
