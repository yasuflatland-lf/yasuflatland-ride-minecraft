import type { Block, Entity, Player } from "@minecraft/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SwitchLantern } from "../../../src/application/camp/switchLantern";
import { asTentId, type TentId } from "../../../src/domain/camp/tent";
import type { DimensionId } from "../../../src/domain/shared/ids";
import type { Vec3 } from "../../../src/domain/shared/vec";
import { lanternSwitchTarget } from "../../../src/infrastructure/camp/bedrock/lanternSwitch";
import { CHAIR_KINDS } from "../../../src/infrastructure/camp/identifiers";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

beforeEach(() => {
  resetFakeBedrock();
  fakeBedrock.tick = 42;
});
vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);

const TENT = asTentId("-7");
const INSIDE = { x: 0.5, y: 64, z: 0.5 };
const OUTSIDE = { x: 50.5, y: 64, z: 50.5 };
const BLOCK = { typeId: "yasu_ride:tent_wall" } as unknown as Block;

function player(
  over: { isValid?: boolean; at?: Vec3; mount?: string } = {},
): Player {
  return {
    isValid: over.isValid ?? true,
    location: over.at ?? INSIDE,
    dimension: { id: "minecraft:overworld" },
    getComponent: (name: string) =>
      name === "minecraft:riding" && over.mount !== undefined
        ? { entityRidingOn: { typeId: over.mount } }
        : undefined,
  } as unknown as Player;
}

function fixture() {
  const execute = vi.fn(() => true);
  const tentContaining = vi.fn(
    (_d: DimensionId, feet: Vec3): TentId | undefined =>
      feet.x < 10 ? TENT : undefined,
  );
  const target = lanternSwitchTarget(
    { execute } as unknown as SwitchLantern,
    tentContaining,
  );
  return { execute, tentContaining, target };
}

describe("lanternSwitchTarget", () => {
  beforeEach(() => vi.clearAllMocks());

  it("claims a use and any block press inside a tent on foot or on a Low Chair", () => {
    const { target, tentContaining } = fixture();
    for (const p of [
      player(),
      player({ mount: CHAIR_KINDS.low_chair.typeId }),
    ]) {
      expect(target.claimsItemUse(p)).toBe(true);
      expect(target.claimsBlockPress(p, BLOCK)).toBe(true);
    }
    expect(tentContaining).toHaveBeenCalledWith("minecraft:overworld", INSIDE);
  });

  it("claims nothing for another rider, a player outside, or an invalid player", () => {
    const { target } = fixture();
    for (const p of [
      player({ mount: "yasu_ride:suv" }),
      player({ mount: "yasu_ride:camper" }),
      player({ mount: "minecraft:horse" }),
      player({ at: OUTSIDE }),
      player({ isValid: false }),
    ]) {
      expect(target.claimsItemUse(p)).toBe(false);
      expect(target.claimsBlockPress(p, BLOCK)).toBe(false);
    }
  });

  it("never claims an entity press", () => {
    const { target } = fixture();
    const chair = { typeId: CHAIR_KINDS.low_chair.typeId } as unknown as Entity;
    for (const p of [
      player(),
      player({ mount: CHAIR_KINDS.low_chair.typeId }),
      player({ at: OUTSIDE }),
    ])
      expect(target.claimsEntityPress(p, chair)).toBe(false);
  });

  it("switches the tent the player is in at the current tick, and nothing once they left", () => {
    const { target, execute } = fixture();
    target.switchFor(player());
    expect(execute).toHaveBeenCalledExactlyOnceWith({ tentId: TENT, tick: 42 });
    target.switchFor(player({ at: OUTSIDE }));
    target.switchFor(player({ isValid: false }));
    expect(execute).toHaveBeenCalledTimes(1);
  });
});
