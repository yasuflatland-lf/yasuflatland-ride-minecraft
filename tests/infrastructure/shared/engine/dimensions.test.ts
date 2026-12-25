import { beforeEach, describe, expect, it, vi } from "vitest";
import { asDimensionId } from "../../../../src/domain/shared/ids";
import { dimensionById } from "../../../../src/infrastructure/shared/engine/dimensions";
import { fakeBedrock, resetFakeBedrock } from "../../../support/fakeBedrock";

const { world } = fakeBedrock;

vi.mock("@minecraft/server", async () =>
  (await import("../../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => resetFakeBedrock());

describe("dimensionById", () => {
  it("returns the dimension for a known id", () => {
    const dimension = { id: "minecraft:overworld" };
    world.getDimension.mockReset().mockReturnValue(dimension);
    expect(dimensionById(asDimensionId(dimension.id))).toBe(dimension);
    expect(world.getDimension).toHaveBeenCalledExactlyOnceWith(dimension.id);
  });

  it("returns undefined when the lookup throws", () => {
    world.getDimension.mockReset().mockImplementation(() => {
      throw new Error("unknown dimension");
    });
    expect(dimensionById(asDimensionId("unknown"))).toBeUndefined();
    expect(world.getDimension).toHaveBeenCalledExactlyOnceWith("unknown");
  });
});
