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
