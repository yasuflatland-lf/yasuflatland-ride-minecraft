import { beforeEach, expect, it, vi } from "vitest";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { TOOLBOX_SPEC } from "../../../src/domain/toolbox/spec";
import type { ToolItemId } from "../../../src/domain/toolbox/stock";
import { toolboxDrops } from "../../../src/infrastructure/toolbox/drops";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

const getEntity = fakeBedrock.world.getEntity;
vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);

const playerId = asPlayerId("p");
const toolbox = "yasu_ride:toolbox" as ToolItemId;
const location = { x: 1, y: 2, z: 3 };
const radius = TOOLBOX_SPEC.atFeetRadius;
const getEntities = vi.fn();

function droppedItem(typeId: string) {
  return {
    getComponent: vi.fn((name: string) =>
      name === "minecraft:item" ? { itemStack: { typeId } } : undefined,
    ),
  };
}

beforeEach(() => {
  resetFakeBedrock();
  vi.resetAllMocks();
  getEntity.mockReturnValue({
    typeId: "minecraft:player",
    isValid: true,
    location,
    dimension: { getEntities },
  });
});

it("queries nearby item entities and matches the requested item ID", () => {
  const stone = droppedItem("minecraft:stone");
  const box = droppedItem(toolbox);
  getEntities.mockReturnValue([stone, box]);

  expect(toolboxDrops.liesNear(playerId, toolbox, radius)).toBe(true);
  expect(getEntity).toHaveBeenCalledWith(playerId);
  expect(getEntities).toHaveBeenCalledExactlyOnceWith({
    type: "minecraft:item",
    location,
    maxDistance: radius,
  });
  expect(stone.getComponent).toHaveBeenCalledWith("minecraft:item");
  expect(box.getComponent).toHaveBeenCalledWith("minecraft:item");

  getEntities.mockReturnValue([stone, { getComponent: () => undefined }]);
  expect(toolboxDrops.liesNear(playerId, toolbox, radius)).toBe(false);
  expect(
    toolboxDrops.liesNear(playerId, "minecraft:stone" as ToolItemId, radius),
  ).toBe(true);
});

it("answers false when the player is missing", () => {
  getEntity.mockReturnValue(undefined);
  expect(toolboxDrops.liesNear(playerId, toolbox, radius)).toBe(false);
  expect(getEntities).not.toHaveBeenCalled();
});

it("answers false when the query throws", () => {
  getEntities.mockImplementation(() => {
    throw new Error("unreadable area");
  });
  expect(toolboxDrops.liesNear(playerId, toolbox, radius)).toBe(false);
});
