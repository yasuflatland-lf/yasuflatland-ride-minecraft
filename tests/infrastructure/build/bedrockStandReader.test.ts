import { beforeEach, expect, it, vi } from "vitest";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { BedrockStandReader } from "../../../src/infrastructure/build/bedrock/bedrockStandReader";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

const { world } = fakeBedrock;

beforeEach(() => resetFakeBedrock());
vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule({
    GameMode: {},
  }),
);
const id = asPlayerId("builder");
const reader = new BedrockStandReader({ facingOf: () => "east" });
it.each([64, 63.9375, 63.875, 64.5])("reads feet at %s while riding", (y) => {
  world.getEntity.mockReturnValue({
    typeId: "minecraft:player",
    isValid: true,
    dimension: { id: "overworld" },
    location: { x: -0.5, y, z: 1.8 },
    getComponent: () => ({ entityRidingOn: {} }),
  });
  expect(reader.standOf(id)).toEqual({
    dimensionId: "overworld",
    cell: { x: -1, y: 64, z: 1 },
    facing: "east",
  });
});
it("has no spot when missing, invalid or unreadable", () => {
  for (const entity of [
    undefined,
    { typeId: "minecraft:player", isValid: false },
    {
      typeId: "minecraft:player",
      isValid: true,
      get location() {
        throw new Error("gone");
      },
    },
  ]) {
    world.getEntity.mockReturnValue(entity);
    expect(reader.standOf(id)).toBeUndefined();
  }
});
