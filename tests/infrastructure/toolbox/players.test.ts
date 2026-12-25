import { beforeEach, expect, it, vi } from "vitest";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { toolboxPlayers } from "../../../src/infrastructure/toolbox/players";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

const getEntity = fakeBedrock.world.getEntity;
vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);

const picker = asPlayerId("p");
const location = { x: 1, y: 2, z: 3 };
const getPlayers = vi.fn();

beforeEach(() => {
  resetFakeBedrock();
  vi.resetAllMocks();
  getEntity.mockReturnValue({
    typeId: "minecraft:player",
    isValid: true,
    location,
    dimension: { getPlayers },
  });
});

it("queries the picker's dimension and excludes the picker", () => {
  getPlayers.mockReturnValue([{ id: picker }, { id: "a" }, { id: "b" }]);
  expect(toolboxPlayers.near(picker, 4)).toEqual(["a", "b"]);
  expect(getEntity).toHaveBeenCalledWith(picker);
  expect(getPlayers).toHaveBeenCalledExactlyOnceWith({
    location,
    maxDistance: 4,
  });
});

it("returns no neighbors for a missing or invalid picker", () => {
  getEntity.mockReturnValueOnce(undefined).mockReturnValueOnce({
    typeId: "minecraft:player",
    isValid: false,
    dimension: { getPlayers },
  });
  expect(toolboxPlayers.near(picker, 4)).toEqual([]);
  expect(toolboxPlayers.near(picker, 4)).toEqual([]);
  expect(getPlayers).not.toHaveBeenCalled();
});

it("returns no neighbors when the area is unreadable", () => {
  getPlayers.mockImplementation(() => {
    throw new Error("unreadable area");
  });
  expect(toolboxPlayers.near(picker, 4)).toEqual([]);
});
