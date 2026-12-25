import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  EMPTY_ANNOUNCED,
  withAnnounced,
} from "../../../../src/domain/build/placer/announced";
import {
  parseStructureName,
  type StructureName,
} from "../../../../src/domain/build/placer/structureName";
import { BUILD_SPEC } from "../../../../src/domain/build/spec";

const limit = BUILD_SPEC.placerAnnouncedMemoryLimit;
const name = fc
  .string({ maxLength: 8 })
  .map(parseStructureName)
  .filter((name) => name !== undefined);
const batches = fc.array(fc.array(name, { maxLength: 120, size: "max" }), {
  maxLength: 10,
  size: "max",
});

it("keeps the first distinct names in arrival order and flags exactly the sequences over the limit", async () => {
  const names = Array.from({ length: limit + 1 }, (_, i) => String(i))
    .map(parseStructureName)
    .filter((name) => name !== undefined);
  const atLimit = [names.slice(0, limit / 2), names.slice(0, limit)];
  await fc.assert(
    fc.property(batches, (sequence) => {
      let state = EMPTY_ANNOUNCED;
      const seen = new Set<StructureName>();
      for (const names of sequence) {
        for (const name of names) seen.add(name);
        const next = withAnnounced(state, names);
        if (seen.size <= state.names.length)
          expect(next.names).toBe(state.names);
        state = next;
        expect(state.names).toEqual([...seen].slice(0, limit));
        expect(state.dropped).toBe(seen.size > limit);
      }
    }),
    // Shrinking hundreds of strings can hide the counterexample behind a timeout.
    {
      endOnFailure: true,
      examples: [[atLimit], [[...atLimit, names.slice(limit)]]],
    },
  );
});

it("never clears the dropped flag, even when a later batch repeats only kept names", async () => {
  await fc.assert(
    fc.property(batches, (sequence) => {
      let state = EMPTY_ANNOUNCED;
      for (const names of sequence) {
        const next = withAnnounced(state, names);
        if (state.dropped) expect(next.dropped).toBe(true);
        state = next;
        const repeated = withAnnounced(state, state.names);
        expect(repeated.names).toBe(state.names);
        expect(repeated.dropped).toBe(state.dropped);
      }
    }),
    { endOnFailure: true },
  );
});
