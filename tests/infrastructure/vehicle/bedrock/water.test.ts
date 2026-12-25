import type { Dimension } from "@minecraft/server";
import { expect, it, vi } from "vitest";
import { flowStepOf } from "../../../../src/infrastructure/vehicle/bedrock/water";

const at = { x: -0.2, y: 63.75, z: 2.5 };

function read(getBlock: () => unknown) {
  return flowStepOf({ getBlock } as unknown as Dimension, at);
}

it.each(["minecraft:water", "minecraft:flowing_water"])(
  "reads horizontal steps only for %s",
  (typeId) => {
    for (let depth = 0; depth <= 15; depth++) {
      const getState = vi.fn(() => depth);
      const getBlock = vi.fn(() => ({ typeId, permutation: { getState } }));
      expect(read(getBlock)).toBe(depth >= 1 && depth <= 7 ? depth : undefined);
      expect(getBlock).toHaveBeenCalledWith({ x: -1, y: 63, z: 2 });
      expect(getState).toHaveBeenCalledWith("liquid_depth");
    }
  },
);

it.each([
  "minecraft:oak_stairs",
  "minecraft:air",
  "minecraft:bubble_column",
  "minecraft:lava",
])("ignores %s", (typeId) => {
  expect(
    read(() => ({
      typeId,
      isWaterlogged: typeId === "minecraft:oak_stairs",
      permutation: { getState: () => 6 },
    })),
  ).toBeUndefined();
});

it("returns no step for missing or unloaded cells", () => {
  expect(read(() => undefined)).toBeUndefined();
  expect(
    read(() => {
      throw new Error("unloaded");
    }),
  ).toBeUndefined();
});
