import type { Dimension } from "@minecraft/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cellOf } from "../../../../src/domain/shared/cells";
import { asDimensionId } from "../../../../src/domain/shared/ids";
import {
  chunkLoadedAt,
  isSolidTop,
  sampleBlock,
} from "../../../../src/infrastructure/shared/engine/blocks";
import { fakeBedrock, resetFakeBedrock } from "../../../support/fakeBedrock";

const { world } = fakeBedrock;

const game = { getBlockFromRay: vi.fn() };
vi.mock("@minecraft/server", async () =>
  (await import("../../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => resetFakeBedrock());

const dimension = asDimensionId("overworld");
const cell = cellOf({ x: 1, y: 2, z: 3 });
const fullTop = {
  face: "Up",
  faceLocation: { y: 0 },
  block: { location: cell },
};

it.each([
  ["full top", fullTop, true],
  ["bottom slab", { ...fullTop, faceLocation: { y: 0.5 } }, false],
  ["side face", { ...fullTop, face: "West" }, false],
  ["other cell", { ...fullTop, block: { location: { ...cell, y: 1 } } }, false],
  ["miss", undefined, false],
] as const)("checks solid support for a %s", (_, hit, expected) => {
  world.getDimension.mockReturnValue({
    getBlockFromRay: game.getBlockFromRay,
  });
  game.getBlockFromRay.mockReturnValue(hit);
  expect(isSolidTop(dimension, cell)).toBe(expected);
  expect(world.getDimension).toHaveBeenCalledWith(dimension);
  expect(game.getBlockFromRay).toHaveBeenCalledWith(
    { x: 1.5, y: 3.5, z: 3.5 },
    { x: 0, y: -1, z: 0 },
    {
      maxDistance: 1,
      includeLiquidBlocks: false,
      includePassableBlocks: false,
    },
  );
});

it("refuses support when the dimension lookup throws", () => {
  world.getDimension.mockImplementationOnce(() => {
    throw new Error("unknown dimension");
  });
  expect(isSolidTop(dimension, cell)).toBe(false);
});

describe("sampleBlock", () => {
  const block = { typeId: "minecraft:stone", isAir: false, isLiquid: false };

  it("samples the height state of a snow layer without probing solidity", () => {
    const snow = { ...block, typeId: "minecraft:snow_layer" };
    const getState = vi.fn(() => 3);
    const source = {
      getBlock: () => ({ ...snow, permutation: { getState } }),
    } as unknown as Dimension;
    expect(sampleBlock(source, cell, { probeSolidity: false })).toEqual({
      ...snow,
      solidTop: false,
      snowHeight: 3,
    });
    expect(getState).toHaveBeenCalledExactlyOnceWith("height");
  });

  it.each([
    ["the origin", { location: cell }, true],
    ["a different cell", { location: { ...cell, y: cell.y + 1 } }, false],
    ["no block", undefined, false],
  ] as const)(
    "samples solidity when the probe finds %s",
    (_, hit, solidTop) => {
      const getBlock = vi.fn(() => block);
      const getBlockAbove = vi.fn(() => hit);
      const source = { getBlock, getBlockAbove } as unknown as Dimension;
      expect(sampleBlock(source, cell)).toEqual({ ...block, solidTop });
      expect(getBlock).toHaveBeenCalledExactlyOnceWith(cell);
      expect(getBlockAbove).toHaveBeenCalledExactlyOnceWith(cell, {
        maxDistance: 1,
        includeLiquidBlocks: false,
        includePassableBlocks: false,
      });
    },
  );

  it("returns no sample or probe when the block is unloaded", () => {
    const getBlock = vi.fn(() => undefined);
    const getBlockAbove = vi.fn();
    const source = { getBlock, getBlockAbove } as unknown as Dimension;
    expect(sampleBlock(source, cell)).toBeUndefined();
    expect(getBlockAbove).not.toHaveBeenCalled();
  });
});

describe("chunkLoadedAt", () => {
  const location = { x: 1.5, y: 64, z: -2.5 };

  it.each([
    ["a defined block", {}, true],
    ["an undefined block", undefined, false],
  ])("handles %s", (_name, block, expected) => {
    const getBlock = vi.fn(() => block);
    expect(chunkLoadedAt({ getBlock } as unknown as Dimension, location)).toBe(
      expected,
    );
    expect(getBlock).toHaveBeenCalledExactlyOnceWith(location);
  });

  it("returns false when the block read throws", () => {
    const getBlock = vi.fn(() => {
      throw new Error("unloaded");
    });
    expect(chunkLoadedAt({ getBlock } as unknown as Dimension, location)).toBe(
      false,
    );
    expect(getBlock).toHaveBeenCalledExactlyOnceWith(location);
  });
});
