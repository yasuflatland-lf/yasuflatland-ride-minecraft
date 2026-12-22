import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  EMPTY_ANNOUNCED_NAMES,
  withAnnounced,
} from "../../../src/domain/build/placer/announced";
import { BUILD_SPEC } from "../../../src/domain/build/spec";

it("keeps the first distinct names across batches and reports only new names that do not fit", async () => {
  const limit = BUILD_SPEC.placerAnnouncedMemoryLimit;
  const batch = fc.array(fc.string({ maxLength: 8 }), {
    minLength: 80,
    maxLength: 120,
  });
  await fc.assert(
    fc.property(fc.array(batch, { minLength: 1, maxLength: 8 }), (batches) => {
      let state = EMPTY_ANNOUNCED_NAMES;
      const seen = new Set<string>();
      for (const names of batches) {
        for (const name of names) seen.add(name);
        const expected = [...seen].slice(0, limit);
        const result = withAnnounced(state, names);
        expect(result.state).toEqual(expected);
        expect(result.dropped).toBe(
          names.some((name) => !expected.includes(name)),
        );
        if (expected.length === state.length) expect(result.state).toBe(state);
        state = result.state;
        const repeated = withAnnounced(state, expected);
        expect(repeated.state).toBe(state);
        expect(repeated.dropped).toBe(false);
      }
    }),
    // Shrinking up to eight arrays of 80 to 120 strings takes minutes and hides the counterexample.
    { endOnFailure: true },
  );
});
