import * as fc from "fast-check";
import { expect, it } from "vitest";
import { parseStructureName } from "../../../src/domain/build/placer/structureName";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { InMemoryAnnouncedStructures } from "../../../src/infrastructure/build/persistence/inMemoryAnnouncedStructures";

function announcedNames(...raw: string[]) {
  return raw.map(parseStructureName).filter((name) => name !== undefined);
}

it("keeps overlapping batches in first arrival order", () => {
  const store = new InMemoryAnnouncedStructures();
  expect(store.add(announcedNames("b", "a"))).toBe(true);
  expect(store.add(announcedNames("a", "c"))).toBe(true);
  expect(store.names()).toEqual(["b", "a", "c"]);
});

it("returns false only when a new name exceeds the limit", () => {
  const store = new InMemoryAnnouncedStructures();
  const names = Array.from(
    { length: BUILD_SPEC.placerAnnouncedMemoryLimit },
    (_, i) => String(i),
  );
  expect(store.add(announcedNames(...names))).toBe(true);
  expect(store.add(announcedNames("0"))).toBe(true);
  expect(store.droppedAny()).toBe(false);
  expect(store.add(announcedNames("extra"))).toBe(false);
  expect(store.droppedAny()).toBe(true);
  expect(store.add(announcedNames("0"))).toBe(true);
  expect(store.droppedAny()).toBe(true);
  expect(store.names()).toEqual(names);
});

it("reports dropped names per batch and remembers overflow across batches", async () => {
  const limit = BUILD_SPEC.placerAnnouncedMemoryLimit;
  const batch = fc.array(fc.integer({ min: 0, max: 2 * limit }), {
    minLength: 80,
    maxLength: 120,
  });
  await fc.assert(
    fc.property(fc.array(batch, { minLength: 5, maxLength: 10 }), (batches) => {
      const store = new InMemoryAnnouncedStructures();
      const seen = new Set<string>();
      for (const ids of batches) {
        const names = announcedNames(...ids.map(String));
        for (const name of names) seen.add(name);
        const kept = new Set([...seen].slice(0, limit));
        expect(store.add(names)).toBe(names.every((name) => kept.has(name)));
        expect(store.droppedAny()).toBe(seen.size > limit);
      }
    }),
    { endOnFailure: true },
  );
});
