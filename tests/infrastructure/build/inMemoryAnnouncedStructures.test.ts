import { expect, it } from "vitest";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { InMemoryAnnouncedStructures } from "../../../src/infrastructure/build/persistence/inMemoryAnnouncedStructures";

it("keeps overlapping batches in first arrival order", () => {
  const store = new InMemoryAnnouncedStructures();
  expect(store.add(["b", "a"])).toBe(true);
  expect(store.add(["a", "c"])).toBe(true);
  expect(store.names()).toEqual(["b", "a", "c"]);
});

it("returns false only when a new name exceeds the limit", () => {
  const store = new InMemoryAnnouncedStructures();
  const names = Array.from(
    { length: BUILD_SPEC.placerAnnouncedMemoryLimit },
    (_, i) => String(i),
  );
  expect(store.add(names)).toBe(true);
  expect(store.add(["0"])).toBe(true);
  expect(store.add(["extra"])).toBe(false);
  expect(store.names()).toEqual(names);
});
