import { beforeEach, expect, it, vi } from "vitest";
import { DEFAULT_PLACEMENT } from "../../../src/domain/build/placer/memory";
import { structureHandle } from "../../../src/domain/build/structure/handle";
import { DynamicPropertyPlacerMemory } from "../../../src/infrastructure/build/persistence/dynamicPropertyPlacerMemory";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

const { world } = fakeBedrock;

const get = world.getDynamicProperty;
const set = world.setDynamicProperty;
vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);
const key = "yasu_build:placer_memory",
  name = structureHandle("mystructure:a"),
  placement = { front: "east" as const, lift: 1 };
beforeEach(() => resetFakeBedrock());
it("replaces garbage on the next write and reads lazily once per instance", () => {
  fakeBedrock.worldProperties.set(key, "{");
  const store = new DynamicPropertyPlacerMemory();
  expect(get).not.toHaveBeenCalled();
  expect(store.placementOf(name)).toEqual(DEFAULT_PLACEMENT);
  store.remember(name, placement);
  expect(set).toHaveBeenCalledWith(key, '[["mystructure:a","east",1,0,1]]');
  for (let i = 0; i < 10; i++)
    expect(store.placementOf(name)).toEqual(placement);
  expect(get).toHaveBeenCalledExactlyOnceWith(key);
  expect(new DynamicPropertyPlacerMemory().placementOf(name)).toEqual(
    placement,
  );
});
it("rewrites a legacy property in the new format on the next update", () => {
  fakeBedrock.worldProperties.set(key, '[["mystructure:a","south",2,1]]');
  const store = new DynamicPropertyPlacerMemory();
  const remembered = store.placementOf(name);
  expect(remembered).toStrictEqual({ front: undefined, lift: 2 });
  expect(store.typedNames()).toEqual([name]);
  store.remember(name, remembered);
  expect(set).toHaveBeenCalledWith(key, '[["mystructure:a","",2,1,1]]');
});

it("logs each failed operation once and continues from cache", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    const fail = () => {
      throw new Error("unavailable");
    };
    get.mockImplementation(fail);
    set.mockImplementation(fail);
    const store = new DynamicPropertyPlacerMemory();
    expect(store.placementOf(name)).toEqual(DEFAULT_PLACEMENT);
    store.remember(name, DEFAULT_PLACEMENT);
    store.remember(name, placement);
    expect(store.placementOf(name)).toEqual(placement);
    expect(get).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(2);
  } finally {
    warn.mockRestore();
  }
});

it("reloads typed names in most recent order from the same property", () => {
  const store = new DynamicPropertyPlacerMemory();
  const other = structureHandle("pack:b");
  store.noteTyped(name);
  store.noteTyped(other);
  store.remember(name, placement);
  const loaded = new DynamicPropertyPlacerMemory();
  expect(loaded.typedNames()).toEqual([name, other]);
  expect(loaded.placementOf(name)).toEqual(placement);
});
