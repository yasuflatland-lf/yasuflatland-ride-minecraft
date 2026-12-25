import type { Block, Entity, Player } from "@minecraft/server";
import { beforeEach, expect, it, vi } from "vitest";
import type { SwitchGasLantern } from "../../../src/application/camp/switchGasLantern";
import { gasLanternSwitchTarget } from "../../../src/infrastructure/camp/bedrock/gasLanternSwitch";
import { GAS_LANTERN_TYPE } from "../../../src/infrastructure/camp/identifiers";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

beforeEach(() => {
  resetFakeBedrock();
  fakeBedrock.tick = 42;
});
vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);
const player = {} as Player;
const entity = (typeId = GAS_LANTERN_TYPE, isValid = true) =>
  ({ id: "lantern", typeId, isValid }) as Entity;

it("claims only Gas Lantern entity presses and switches only valid pressed lanterns", () => {
  const switchLantern = vi.fn();
  const target = gasLanternSwitchTarget({
    execute: switchLantern,
  } as unknown as SwitchGasLantern);
  expect(target.claimsItemUse(player)).toBe(false);
  expect(target.claimsBlockPress(player, {} as Block)).toBe(false);
  expect(target.claimsEntityPress(player, entity())).toBe(true);
  expect(target.claimsEntityPress(player, entity("yasu_ride:tent"))).toBe(
    false,
  );
  target.switchFor(player);
  target.switchFor(player, entity(GAS_LANTERN_TYPE, false));
  target.switchFor(player, entity("yasu_ride:tent"));
  expect(switchLantern).not.toHaveBeenCalled();
  target.switchFor(player, entity());
  expect(switchLantern).toHaveBeenCalledExactlyOnceWith("lantern", 42);
});
