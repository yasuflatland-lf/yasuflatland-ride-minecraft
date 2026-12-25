import type { Entity } from "@minecraft/server";
import * as fc from "fast-check";
import { beforeEach, expect, it, vi } from "vitest";
import { cellOf } from "../../../../src/domain/shared/cells";
import { asDimensionId, asPlayerId } from "../../../../src/domain/shared/ids";
import {
  gearAdapter,
  gearEntities,
  gearFeedback,
  gearGroundChecks,
  isGearNear,
  spawnIn,
} from "../../../../src/infrastructure/shared/gear/gearEntity";
import { fakeBedrock, resetFakeBedrock } from "../../../support/fakeBedrock";

const { world } = fakeBedrock;

vi.mock("@minecraft/server", async () =>
  (await import("../../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => resetFakeBedrock());

const dimension = asDimensionId("overworld");
const at = cellOf({ x: 1, y: 64, z: -2 });
const id = "gear-id";
const typeId = "test:gear";
const itemId = "test:gear_item";

beforeEach(() => vi.resetAllMocks());

it("only finds and removes valid entities of the configured types", () => {
  const gear = gearEntities(new Set([typeId, "test:other_gear"]));
  const remove = vi.fn();
  const entity = { typeId, isValid: true, remove };
  for (const result of [
    undefined,
    { ...entity, typeId: "minecraft:pig" },
    { ...entity, isValid: false },
  ]) {
    world.getEntity.mockReturnValue(result);
    expect(gear.entity(id)).toBeUndefined();
    gear.remove(id);
  }
  world.getEntity.mockImplementation(() => {
    throw new Error("malformed ID");
  });
  expect(gear.entity(id)).toBeUndefined();
  gear.remove(id);
  expect(remove).not.toHaveBeenCalled();

  world.getEntity.mockReturnValue(entity);
  expect(gear.entity(id)).toBe(entity);
  gear.remove(id);
  expect(remove).toHaveBeenCalledOnce();
});

it("drops the mapped item only for loaded gear of a known kind", () => {
  for (const state of ["matching", "other", "unloaded"]) {
    for (const hasItem of [true, false]) {
      const spawnItem = vi.fn();
      const entity = {
        typeId: state === "other" ? "minecraft:pig" : typeId,
        isValid: true,
        dimension: { id: dimension, spawnItem },
        location: at,
      };
      world.getDimension.mockReturnValue(entity.dimension);
      world.getEntity.mockReturnValue(
        state === "unloaded" ? undefined : entity,
      );
      const itemOf = vi.fn(() => (hasItem ? itemId : undefined));
      const gear = gearAdapter({ typeIds: typeId, itemOf });
      const drop = gear.itemReturnOf(id);
      expect(itemOf.mock.calls).toEqual(state === "matching" ? [[entity]] : []);
      if (state === "matching" && hasItem) {
        expect(drop).toEqual({ item: itemId, dimension, at });
        if (drop) gear.returnItem(drop);
        expect(spawnItem).toHaveBeenCalledExactlyOnceWith(
          { typeId: itemId, amount: 1 },
          at,
        );
      } else {
        expect(drop).toBeUndefined();
        expect(spawnItem).not.toHaveBeenCalled();
      }
    }
  }
});

it("counts an unreadable area as near", async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom("some", "none", "throws"),
      fc.double({ min: 0, max: 100, noNaN: true }),
      (outcome, maxDistance) => {
        const getEntities = vi.fn(() => {
          if (outcome === "throws") throw new Error("unloaded chunk");
          return outcome === "some" ? [{ typeId }] : [];
        });
        world.getDimension.mockReturnValue({ getEntities });

        expect(isGearNear(dimension, typeId, at, maxDistance)).toBe(
          outcome !== "none",
        );
        expect(getEntities).toHaveBeenCalledExactlyOnceWith({
          type: typeId,
          location: at,
          maxDistance,
        });
      },
    ),
  );
});

it("returns undefined when the requested dimension is unknown", () => {
  world.getDimension.mockImplementation(() => {
    throw new Error("unknown dimension");
  });
  expect(spawnIn(dimension, typeId, at, 90)).toBeUndefined();
  expect(world.getDimension).toHaveBeenCalledExactlyOnceWith(dimension);
});

it("rotates the entity before setup and rolls it back if setup fails", () => {
  const entity = { setRotation: vi.fn(), remove: vi.fn() };
  const spawnEntity = vi.fn(() => entity);
  world.getDimension.mockReturnValue({ spawnEntity });
  const setup = vi.fn<(entity: Entity) => void>(() => {
    throw new Error("failed setup");
  });

  expect(spawnIn(dimension, typeId, at, 90, setup)).toBeUndefined();
  expect(spawnEntity).toHaveBeenCalledExactlyOnceWith(typeId, at);
  expect(entity.setRotation).toHaveBeenCalledExactlyOnceWith({ x: 0, y: 90 });
  expect(entity.setRotation).toHaveBeenCalledBefore(setup);
  expect(setup).toHaveBeenCalledExactlyOnceWith(entity);
  expect(entity.remove).toHaveBeenCalledOnce();
});

it("sends the configured feedback keys with their translation arguments", () => {
  const playerId = asPlayerId("player");
  const setActionBar = vi.fn();
  world.getEntity.mockReturnValue({
    typeId: "minecraft:player",
    isValid: true,
    onScreenDisplay: { setActionBar },
  });
  const feedback = gearFeedback("gear");
  feedback.showBlocked(playerId);
  feedback.showHitsLeft(playerId, 2);
  feedback.showTaken(playerId);
  feedback.showRefused(playerId, "occupied", []);
  feedback.showRefused(playerId, "busy");
  expect(setActionBar.mock.calls).toEqual([
    [{ translate: "yasu_ride.gear.blocked", with: [] }],
    [{ translate: "yasu_ride.gear.hits_left", with: ["2"] }],
    [{ translate: "yasu_ride.gear.taken", with: [] }],
    [{ translate: "yasu_ride.gear.occupied", with: [] }],
    [{ translate: "yasu_ride.gear.busy" }],
  ]);
});

it("checks block support and camp space in the requested dimension", () => {
  const getBlockFromRay = vi.fn(() => ({
    face: "Up",
    faceLocation: { y: 0 },
    block: { location: at },
  }));
  world.getDimension.mockReturnValue({ getBlockFromRay });
  const isCampSpace = vi.fn(() => true);
  const ground = gearGroundChecks({ isCampSpace });

  expect(ground.isSolidTop(dimension, at)).toBe(true);
  expect(world.getDimension).toHaveBeenCalledExactlyOnceWith(dimension);
  expect(ground.isCampSpace(dimension, at)).toBe(true);
  expect(isCampSpace).toHaveBeenCalledExactlyOnceWith(dimension, at);
});
