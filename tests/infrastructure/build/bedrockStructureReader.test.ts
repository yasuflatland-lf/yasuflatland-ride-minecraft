import { beforeEach, expect, it, vi } from "vitest";
import { structureHandle } from "../../../src/domain/build/structure/handle";
import { cellOf } from "../../../src/domain/shared/cells";
import { bedrockStructureReader } from "../../../src/infrastructure/build/bedrock/bedrockStructureReader";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);
const get = vi.fn();
const handle = structureHandle("pack:room");
beforeEach(() => {
  resetFakeBedrock();
  get.mockReset();
  Object.assign(fakeBedrock.world, { structureManager: { get } });
});

it("returns undefined for missing structures and unreadable sizes", () => {
  expect(bedrockStructureReader.open(handle)).toBeUndefined();
  expect(get).toHaveBeenCalledWith(handle);
  get.mockImplementationOnce(() => {
    throw new Error("lookup failed");
  });
  expect(bedrockStructureReader.open(handle)).toBeUndefined();
  get.mockReturnValue({
    get size() {
      throw new Error("size unavailable");
    },
  });
  expect(bedrockStructureReader.open(handle)).toBeUndefined();
});

it("reads relative block types and skips throwing or missing permutations", () => {
  const size = { x: 5, y: 3, z: 5 };
  const cell = cellOf({ x: 2, y: 1, z: 0 });
  const getBlockPermutation = vi
    .fn()
    .mockImplementationOnce(() => {
      throw new Error("unreadable");
    })
    .mockReturnValueOnce(undefined)
    .mockReturnValueOnce({ type: { id: "minecraft:wooden_door" } });
  get.mockReturnValue({ size, getBlockPermutation });
  const cells = bedrockStructureReader.open(handle);
  expect(cells?.size).toEqual(size);
  expect(cells?.typeAt(cell)).toBeUndefined();
  expect(cells?.typeAt(cell)).toBeUndefined();
  expect(cells?.typeAt(cell)).toBe("minecraft:wooden_door");
  const typeId = "minecraft:wooden_door";
  const states = { upper_block_bit: true };
  getBlockPermutation
    .mockReturnValueOnce({ type: { id: typeId }, getAllStates: () => states })
    .mockReturnValueOnce(undefined)
    .mockImplementationOnce(() => {
      throw new Error("unreadable");
    });
  expect(cells?.stateAt(cell)).toEqual({ typeId, states });
  expect(cells?.stateAt(cell)).toBeUndefined();
  expect(cells?.stateAt(cell)).toBeUndefined();
  expect(getBlockPermutation).toHaveBeenCalledWith(cell);
});
