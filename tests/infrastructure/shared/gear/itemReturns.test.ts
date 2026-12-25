import type { Entity } from "@minecraft/server";
import * as fc from "fast-check";
import { beforeEach, expect, it, vi } from "vitest";
import {
  CHAIR_SPEC,
  DUTCH_OVEN_SPEC,
  FIRE_PIT_SPEC,
  GAS_LANTERN_SPEC,
  ROOF_TENT_SPEC,
  TABLE_SPEC,
  TENT_SPEC,
} from "../../../../src/domain/camp/spec";
import { FURNITURE_SPEC } from "../../../../src/domain/resort/furniture";
import {
  BEACH_CHAIR_SPEC,
  PARASOL_SPEC,
} from "../../../../src/domain/resort/spec";
import type { GiveBackPolicy } from "../../../../src/domain/shared/giveBack";
import { asDimensionId, asPlayerId } from "../../../../src/domain/shared/ids";
import {
  giveItemReturn,
  itemReturnAt,
} from "../../../../src/infrastructure/shared/gear/itemReturns";
import { fakeBedrock, resetFakeBedrock } from "../../../support/fakeBedrock";

const { world } = fakeBedrock;

vi.mock("@minecraft/server", async () =>
  (await import("../../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => resetFakeBedrock());

const dimension = asDimensionId("overworld");
const at = { x: 1.5, y: 64, z: -2.5 };
const itemId = "test:gear_item";

beforeEach(() => vi.resetAllMocks());

const source = {
  dimension: { id: dimension },
  location: at,
} as unknown as Entity;
const receiver = asPlayerId("player");
const stack = { typeId: itemId, amount: 1 };

it.each([false, true])(
  "gives to a valid receiver and drops overflow at their feet (full %s)",
  (full) => {
    const spawnItem = vi.fn();
    const feet = { x: 8, y: 32, z: 9 };
    const addItem = vi.fn(() => (full ? stack : undefined));
    world.getEntity.mockReturnValue({
      typeId: "minecraft:player",
      isValid: true,
      location: feet,
      dimension: { spawnItem },
      getComponent: () => ({ container: { addItem } }),
    });
    giveItemReturn({ item: itemId, at, dimension, receiver });
    expect(world.getEntity).toHaveBeenCalledExactlyOnceWith(receiver);
    expect(addItem).toHaveBeenCalledExactlyOnceWith(stack);
    expect(spawnItem.mock.calls).toEqual(full ? [[stack, feet]] : []);
    expect(world.getDimension).not.toHaveBeenCalled();
  },
);

it.each(["unset", "unresolvable", "invalid"])(
  "drops at the saved location when the receiver is %s",
  (state) => {
    const spawnItem = vi.fn();
    world.getDimension.mockReturnValue({ spawnItem });
    if (state === "invalid")
      world.getEntity.mockReturnValue({
        typeId: "minecraft:player",
        isValid: false,
      });
    giveItemReturn({
      item: itemId,
      at,
      dimension,
      receiver: state === "unset" ? undefined : receiver,
    });
    expect(world.getDimension).toHaveBeenCalledExactlyOnceWith(dimension);
    expect(spawnItem).toHaveBeenCalledExactlyOnceWith(stack, at);
  },
);

it("selects the hitter only for tents and resort gear", async () => {
  await fc.assert(
    fc.property(fc.string().map(asPlayerId), (id) => {
      const read = (policy: GiveBackPolicy, hitter: typeof id | undefined) =>
        itemReturnAt(source, itemId, policy, hitter);
      for (const spec of [
        CHAIR_SPEC,
        TABLE_SPEC,
        FIRE_PIT_SPEC,
        GAS_LANTERN_SPEC,
        DUTCH_OVEN_SPEC,
      ]) {
        expect(read(spec.giveBack, id)).toEqual({
          item: itemId,
          dimension,
          at,
          receiver: undefined,
        });
      }
      for (const spec of [
        TENT_SPEC,
        ROOF_TENT_SPEC,
        BEACH_CHAIR_SPEC,
        PARASOL_SPEC,
        ...Object.values(FURNITURE_SPEC),
      ]) {
        expect(read(spec.giveBack, id)).toEqual({
          item: itemId,
          dimension,
          at,
          receiver: id,
        });
        expect(read(spec.giveBack, undefined).receiver).toBeUndefined();
      }
    }),
  );
});
