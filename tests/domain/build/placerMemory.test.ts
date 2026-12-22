import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  DEFAULT_PLACEMENT,
  decodePlacerMemory,
  EMPTY_PLACER_MEMORY,
  encodePlacerMemory,
  placementOf,
  withPlacement,
} from "../../../src/domain/build/placer/memory";
import { FACINGS } from "../../../src/domain/build/rotation/facing";

const placement = fc.record({
  front: fc.constantFrom(...FACINGS),
  lift: fc.integer({ min: -64, max: 64 }),
});
it("round trips unique entries in last update order and looks up the latest placement", async () => {
  await fc.assert(
    fc.property(
      fc.array(fc.tuple(fc.integer({ min: 0, max: 100 }), placement), {
        minLength: 90,
        maxLength: 180,
      }),
      (updates) => {
        let state = EMPTY_PLACER_MEMORY;
        const names = new Set<string>();
        for (const [id, p] of updates) {
          const name = String(id);
          names.delete(name);
          names.add(name);
          state = withPlacement(state, name, p);
          expect(placementOf(state, name)).toEqual(p);
        }
        expect(state.map((e) => e.name)).toEqual(
          [...names].reverse().slice(0, 64),
        );
        expect(decodePlacerMemory(encodePlacerMemory(state))).toEqual(state);
      },
    ),
  );
});
it("round trips arbitrary non-empty structure names", async () => {
  const structureName = fc.string({
    minLength: 1,
    unit: fc.oneof(
      fc.constantFrom('"', ",", "[", "]", "\\"),
      fc.string({ unit: "binary", minLength: 1, maxLength: 1 }),
    ),
  });
  await fc.assert(
    fc.property(
      fc.uniqueArray(fc.tuple(structureName, placement), {
        minLength: 1,
        selector: ([name]) => name,
      }),
      (entries) => {
        let state = EMPTY_PLACER_MEMORY;
        for (const [name, p] of entries) {
          state = withPlacement(state, name, p);
        }
        expect(decodePlacerMemory(encodePlacerMemory(state))).toEqual(state);
      },
    ),
  );
});
it("evicts the least recently updated name even after a refresh", async () => {
  await fc.assert(
    fc.property(fc.integer({ min: 0, max: 63 }), (index) => {
      let state = EMPTY_PLACER_MEMORY;
      for (let n = 0; n < 64; n++)
        state = withPlacement(state, String(n), DEFAULT_PLACEMENT);
      state = withPlacement(state, String(index), DEFAULT_PLACEMENT);
      state = withPlacement(state, "new", DEFAULT_PLACEMENT);
      expect(state).toHaveLength(64);
      expect(state.map((e) => e.name)).not.toContain(index === 0 ? "1" : "0");
    }),
  );
});
it.each([
  undefined,
  42,
  "{",
  "[]",
  "{}",
  '[[ "x","up",1 ]]',
  '[["x","north",0.5]]',
])("treats %j as empty", (raw) => {
  expect(decodePlacerMemory(raw)).toEqual([]);
  expect(placementOf(decodePlacerMemory(raw), "x")).toEqual(DEFAULT_PLACEMENT);
});
it("keeps the first valid tuple per name, clamps lifts and ignores extra fields", () => {
  expect(
    decodePlacerMemory(
      '[null,["a","north",90,true],["a","south",0],["b","west",-100]]',
    ),
  ).toEqual([
    { name: "a", front: "north", lift: 64 },
    { name: "b", front: "west", lift: -64 },
  ]);
});
it("preserves a namespace added by the engine to a maximum length input", () => {
  const name = `mystructure:${"a".repeat(128)}`;
  const state = withPlacement(EMPTY_PLACER_MEMORY, name, DEFAULT_PLACEMENT);
  expect(decodePlacerMemory(encodePlacerMemory(state))).toEqual(state);
});
it("fits 64 maximum length names in one property", () => {
  const state = Array.from({ length: 64 }, (_, i) => ({
    name: String(i).padStart(128, "x"),
    front: "south" as const,
    lift: -64,
  }));
  expect(encodePlacerMemory(state).length).toBeLessThan(32767);
});
