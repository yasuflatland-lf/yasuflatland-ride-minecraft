import { beforeEach, expect, it, vi } from "vitest";
import { cellOf } from "../../../src/domain/shared/cells";
import { asDimensionId, asPlayerId } from "../../../src/domain/shared/ids";
import { asWarpPointId } from "../../../src/domain/warp/ids";
import { parseWarpName } from "../../../src/domain/warp/warpName";
import { BedrockWarpFeedback } from "../../../src/infrastructure/warp/bedrock/bedrockWarpFeedback";
import { WARP_MESSAGE } from "../../../src/infrastructure/warp/messages";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

const { world } = fakeBedrock;

const engine = { setActionBar: vi.fn() };
vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);
const playerId = asPlayerId("player");
const homeName = parseWarpName("Home");
if (!homeName) throw new Error("Invalid fixture name");
const point = {
  id: asWarpPointId("warp-1"),
  name: homeName,
  owner: "Alex",
  dimension: asDimensionId("minecraft:overworld"),
  cell: cellOf({ x: 0, y: 64, z: 0 }),
};
const feedback = new BedrockWarpFeedback();
beforeEach(() => {
  resetFakeBedrock();
  vi.resetAllMocks();
  world.getEntity.mockReturnValue({
    typeId: "minecraft:player",
    isValid: true,
    onScreenDisplay: { setActionBar: engine.setActionBar },
  });
});
it.each([
  "registryUnreadable",
  "registryFull",
  "registrationFailed",
  "pointGone",
  "noPoints",
  "teleportFailed",
] as const)("translates %s for the requested player", (method) => {
  feedback[method](playerId, point);
  expect(world.getEntity).toHaveBeenCalledWith(playerId);
  expect(engine.setActionBar).toHaveBeenCalledExactlyOnceWith({
    translate: WARP_MESSAGE[method],
    ...(method === "pointGone" ? { with: ["Home"] } : {}),
  });
});
it.each([
  undefined,
  { typeId: "minecraft:pig", isValid: true },
  { typeId: "minecraft:player", isValid: false },
])("ignores unavailable recipients", (entity) => {
  world.getEntity.mockReturnValue(entity);
  feedback.registryUnreadable(playerId);
  feedback.registryFull(playerId);
  feedback.registrationFailed(playerId);
  feedback.pointGone(playerId, point);
  feedback.noPoints(playerId);
  feedback.teleportFailed(playerId);
  expect(engine.setActionBar).not.toHaveBeenCalled();
});
