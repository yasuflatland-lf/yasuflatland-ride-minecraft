import { beforeEach, expect, it, vi } from "vitest";
import { asTentId } from "../../../src/domain/camp/tent";
import { cellOf } from "../../../src/domain/shared/cells";
import { snapYaw } from "../../../src/domain/shared/facing";
import { asDimensionId } from "../../../src/domain/shared/ids";
import {
  TENTS_PROPERTY,
  TENTS_REBUILDING_PROPERTY,
} from "../../../src/infrastructure/camp/identifiers";
import { DynamicPropertyTentRegistry } from "../../../src/infrastructure/camp/persistence/tentRegistry";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

const game = fakeBedrock.world;

vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => resetFakeBedrock());

const LEGACY_SAVE =
  '[{"id":"-4294967295","dimensionId":"minecraft:overworld","pose":{"x":110,"y":-60,"z":46,"yaw":180}}]';
const legacyEntry = {
  id: asTentId("-4294967295"),
  dimensionId: asDimensionId("minecraft:overworld"),
  pose: { ...cellOf({ x: 110, y: -60, z: 46 }), yaw: snapYaw(180) },
  layout: 1,
};
const entry = {
  layout: 1,
  id: asTentId("7"),
  dimensionId: asDimensionId("minecraft:nether"),
  pose: { ...cellOf({ x: 1, y: 2, z: 3 }), yaw: snapYaw(90) },
};

function savedEntries(): unknown {
  const [key, value] = game.setDynamicProperty.mock.lastCall ?? [];
  expect(key).toBe(TENTS_PROPERTY);
  return JSON.parse(value as string);
}

beforeEach(() => vi.resetAllMocks());

it("reads the world property once, on first use, and writes it on add and remove (ADR 0131)", () => {
  game.getDynamicProperty.mockImplementation((key) =>
    key === TENTS_PROPERTY ? LEGACY_SAVE : undefined,
  );
  const registry = new DynamicPropertyTentRegistry();
  expect(game.getDynamicProperty).not.toHaveBeenCalled();
  expect(registry.all()).toEqual([legacyEntry]);
  registry.all();
  expect(registry.rebuilding).toBe(false);
  expect(game.getDynamicProperty.mock.calls).toEqual([
    [TENTS_PROPERTY],
    [TENTS_REBUILDING_PROPERTY],
  ]);
  registry.add(entry);
  expect(registry.all()).toHaveLength(2);
  expect(savedEntries()).toEqual([legacyEntry, entry]);
  registry.remove(legacyEntry.id);
  expect(savedEntries()).toEqual([entry]);
  registry.remove(asTentId("unknown"));
  expect(game.setDynamicProperty).toHaveBeenCalledTimes(2);
  expect(game.getDynamicProperty).toHaveBeenCalledTimes(2);
  expect(game.setDynamicProperty.mock.calls.map(([key]) => key)).toEqual([
    TENTS_PROPERTY,
    TENTS_PROPERTY,
  ]);
});

it("preserves damage until the first rebuilt write and remembers the mode", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const properties = new Map<string, unknown>([
    [TENTS_PROPERTY, JSON.stringify([legacyEntry, null])],
  ]);
  game.getDynamicProperty.mockImplementation((key) => properties.get(key));
  game.setDynamicProperty.mockImplementation((key, v) =>
    properties.set(key, v),
  );
  const registry = new DynamicPropertyTentRegistry();
  expect(registry.rebuilding).toBe(true);
  expect(registry.all()).toEqual([legacyEntry]);
  expect(game.setDynamicProperty).not.toHaveBeenCalled();
  registry.add(entry);
  expect(game.setDynamicProperty.mock.calls).toEqual([
    [TENTS_REBUILDING_PROPERTY, true],
    [TENTS_PROPERTY, expect.any(String)],
  ]);
  expect(savedEntries()).toEqual([legacyEntry, entry]);
  const next = new DynamicPropertyTentRegistry();
  expect(next.all()).toEqual([legacyEntry, entry]);
  expect(next.rebuilding).toBe(true);
  next.remove(entry.id);
  expect(game.setDynamicProperty.mock.calls.slice(2)).toEqual([
    [TENTS_REBUILDING_PROPERTY, true],
    [TENTS_PROPERTY, expect.any(String)],
  ]);
  expect(savedEntries()).toEqual([legacyEntry]);
  expect(warn).toHaveBeenCalledExactlyOnceWith(
    "[yasu_ride] tent registry unreadable; rebuilding from loaded tents",
  );
  warn.mockRestore();
});

it("starts empty without a saved property", () => {
  expect(new DynamicPropertyTentRegistry().all()).toEqual([]);
});
