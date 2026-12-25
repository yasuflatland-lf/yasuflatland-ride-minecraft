import { expect, it, vi } from "vitest";
import { cellOf } from "../../../src/domain/shared/cells";
import { asDimensionId, asPlayerId } from "../../../src/domain/shared/ids";
import { BedrockTapTargets } from "../../../src/infrastructure/build/bedrock/bedrockTapTargets";
import { TAP_TARGET_TYPE } from "../../../src/infrastructure/build/identifiers";
import { TEST_TAP_TARGET_EVENT } from "../../../src/infrastructure/build/testHooks/identifiers";
import { registerTestTapTarget } from "../../../src/infrastructure/build/testHooks/testTapTarget";

const game = vi.hoisted(() => ({
  subscribe: vi.fn(),
  getAllPlayers: vi.fn(),
  getEntity: vi.fn(),
  getDimension: vi.fn(),
}));
vi.mock("@minecraft/server", () => ({
  ScriptEventSource: { Server: "Server" },
  system: {
    afterEvents: { scriptEventReceive: { subscribe: game.subscribe } },
  },
  world: game,
}));

it("presses only the named player's target in their current dimension", () => {
  const targets = new BedrockTapTargets();
  const other = { id: "other" };
  const own = { id: "own", typeId: TAP_TARGET_TYPE, isValid: true };
  game.getEntity.mockReturnValue(own);
  const dimension = {
    spawnEntity: vi.fn().mockReturnValueOnce(other).mockReturnValueOnce(own),
    getEntities: vi
      .fn()
      .mockReturnValueOnce([other])
      .mockReturnValueOnce([other, own]),
  };
  const player = { id: "builder", name: "Alex", isValid: true, dimension };
  game.getAllPlayers.mockReturnValue([player]);
  game.getDimension.mockReturnValue(dimension);
  const at = {
    dimensionId: asDimensionId("minecraft:nether"),
    cell: cellOf({ x: 1, y: 64, z: 2 }),
  };
  targets.show(asPlayerId("another"), at);
  targets.show(asPlayerId(player.id), at);
  const press = vi.fn();
  registerTestTapTarget(targets, press);
  const receive = game.subscribe.mock.calls[0]?.[0];
  const event = {
    sourceType: "Server",
    id: TEST_TAP_TARGET_EVENT,
    message: player.name,
  };
  receive(event);
  expect(press).not.toHaveBeenCalled();
  receive(event);
  expect(dimension.getEntities).toHaveBeenCalledWith({ type: TAP_TARGET_TYPE });
  expect(press).toHaveBeenCalledExactlyOnceWith(player, own.id);
});
