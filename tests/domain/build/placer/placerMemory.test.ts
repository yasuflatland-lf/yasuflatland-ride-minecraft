import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  DEFAULT_PLACEMENT,
  decodePlacerMemory,
  EMPTY_PLACER_MEMORY,
  encodePlacerMemory,
  placementOf,
  typedNames,
  withPlacement,
  withTyped,
} from "../../../../src/domain/build/placer/memory";
import { FACINGS } from "../../../../src/domain/build/rotation/facing";

const placementFields = {
  front: fc.constantFrom(...FACINGS, undefined),
  lift: fc.integer({ min: -64, max: 64 }),
};
const placement = fc.record(placementFields);
it("round trips unique entries in last update order and looks up the latest placement", async () => {
  await fc.assert(
    fc.property(
      fc.array(
        fc.tuple(fc.integer({ min: 0, max: 100 }), placement, fc.boolean()),
        {
          minLength: 90,
          maxLength: 180,
        },
      ),
      (updates) => {
        let state = EMPTY_PLACER_MEMORY;
        const names = new Set<string>();
        for (const [id, p, typed] of updates) {
          const name = String(id);
          names.delete(name);
          names.add(name);
          state = withPlacement(state, name, p);
          if (typed) state = withTyped(state, name);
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
it("round trips every valid state with arbitrary non-empty structure names", async () => {
  const structureName = fc.string({
    minLength: 1,
    unit: fc.oneof(
      fc.constantFrom('"', ",", "[", "]", "\\"),
      fc.string({ unit: "binary", minLength: 1, maxLength: 1 }),
    ),
  });
  const entry = fc.record(
    { name: structureName, ...placementFields, typed: fc.boolean() },
    { noNullPrototype: true },
  );
  const states = fc.uniqueArray(entry, {
    maxLength: 64,
    selector: (e) => e.name,
  });
  await fc.assert(
    fc.property(states, (state) => {
      expect(decodePlacerMemory(encodePlacerMemory(state))).toStrictEqual(
        state,
      );
    }),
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
  '[["x","",1,0]]',
  '[["x","",1,0,2]]',
  '[["x","up",1,0,1]]',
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
    { name: "a", front: "north", lift: 64, typed: false },
    { name: "b", front: "west", lift: -64, typed: false },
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
    typed: true,
  }));
  expect(encodePlacerMemory(state).length).toBeLessThan(32767);
});

it("orders typed names by latest update and keeps their placements and flags", async () => {
  await fc.assert(
    fc.property(placement, placement, (first, next) => {
      let state = withPlacement(EMPTY_PLACER_MEMORY, "a", first);
      state = withTyped(withTyped(state, "a"), "b");
      expect(placementOf(state, "b")).toEqual(DEFAULT_PLACEMENT);
      expect(typedNames(state)).toEqual(["b", "a"]);
      state = withTyped(state, "a");
      expect(placementOf(state, "a")).toEqual(first);
      expect(typedNames(state)).toEqual(["a", "b"]);
      state = withPlacement(withPlacement(state, "b", next), "c", first);
      expect(typedNames(state)).toEqual(["b", "a"]);
    }),
  );
});
it.each([
  ['["a:b","south",2,1]', undefined, 2, true],
  ['["a:b","east",0,0]', "east", 0, false],
  ['["a:b","south",0,0,1]', "south", 0, false],
  ['["a:b","",3,0,1]', undefined, 3, false],
] as const)("decodes %s", (tuple, front, lift, typed) => {
  expect(decodePlacerMemory(`[${tuple}]`)).toStrictEqual([
    { name: "a:b", front, lift, typed },
  ]);
});

it("keeps an unset front and the lift when marking a name as typed", () => {
  const state = decodePlacerMemory('[["a:b","",3,0,1]]');
  expect(withTyped(state, "a:b")).toStrictEqual([
    { name: "a:b", front: undefined, lift: 3, typed: true },
  ]);
});

it("reads legacy tuples and both numeric flags", () => {
  const state = decodePlacerMemory(
    '[["old","east",1],["listed","west",2,0],["typed","north",3,1]]',
  );
  expect(state.map((e) => e.typed)).toEqual([false, false, true]);
  expect(typedNames(state)).toEqual(["typed"]);
});
