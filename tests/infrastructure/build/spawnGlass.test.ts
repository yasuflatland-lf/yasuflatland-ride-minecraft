import type { Block, Entity, Player } from "@minecraft/server";
import { beforeEach, expect, it, vi } from "vitest";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { Debounces } from "../../../src/domain/shared/debounce";
import { spawnGlassTarget } from "../../../src/infrastructure/build/bedrock/handlers/spawnGlass";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => resetFakeBedrock());

const player = {
  id: "builder",
  dimension: { id: "minecraft:nether" },
  location: { x: -0.5, y: 63.9375, z: 2.2 },
} as Player;

function setup() {
  const execute = vi.fn(() => "placed" as const);
  const target = spawnGlassTarget({
    spawnGlass: { execute },
    debounce: new Debounces(BUILD_SPEC.pasteRepeatTicks),
  });
  return { target, execute };
}

it("floors the player's feet in their current dimension", () => {
  const { target, execute } = setup();
  target.switchFor(player);
  expect(execute).toHaveBeenCalledExactlyOnceWith({
    playerId: player.id,
    dimensionId: player.dimension.id,
    cell: { x: -1, y: 63, z: 2 },
  });
});

it("requires a quiet gap after the most recent press", () => {
  const { target, execute } = setup();
  const R = BUILD_SPEC.pasteRepeatTicks;
  fakeBedrock.tick = 0;
  target.switchFor(player);
  fakeBedrock.tick = R - 1;
  target.switchFor(player);
  fakeBedrock.tick = 2 * R - 2;
  target.switchFor(player);
  expect(execute).toHaveBeenCalledTimes(1);
  fakeBedrock.tick = 3 * R - 2;
  target.switchFor(player);
  expect(execute).toHaveBeenCalledTimes(2);
});

it("claims air and block presses and leaves entities alone", () => {
  const { target } = setup();
  expect(target.claimsItemUse(player)).toBe(true);
  expect(target.claimsBlockPress(player, {} as Block)).toBe(true);
  expect(target.claimsEntityPress(player, {} as Entity)).toBe(false);
});
