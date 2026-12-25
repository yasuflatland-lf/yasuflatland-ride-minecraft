import { Player } from "@minecraft/server";
import { beforeEach, expect, it, vi } from "vitest";
import { TakeBackParasol } from "../../../src/application/resort/takeBackParasol";
import { Repaint } from "../../../src/application/shared/repaint";
import type { ParasolId } from "../../../src/domain/resort/ids";
import { asDimensionId } from "../../../src/domain/shared/ids";
import { registerParasolHits } from "../../../src/infrastructure/resort/bedrock/handlers/hits";
import {
  BEACH_PARASOL,
  BEACH_PARASOL_ITEM,
} from "../../../src/infrastructure/resort/identifiers";
import { giveItemReturn } from "../../../src/infrastructure/shared/gear/itemReturns";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

const pending: (() => void)[] = [];
const game = { dye: true };
beforeEach(() => {
  resetFakeBedrock();
  fakeBedrock.tick = 1;
  fakeBedrock.system.run.mockImplementation((callback) =>
    pending.push(callback),
  );
});
vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);
vi.mock("../../../src/infrastructure/shared/dyes", () => ({
  heldDye: () => (game.dye ? "red" : undefined),
}));

it("does not count dye hits toward recovery and gates a second swing in the tick", () => {
  const setPaint = vi.fn();
  const remove = vi.fn();
  const at = { x: 3, y: 64, z: -1 };
  const spawnItem = vi.fn();
  fakeBedrock.world.getDimension.mockReturnValue({ spawnItem });
  const takeBack = new TakeBackParasol({
    clearCeiling: vi.fn(),
    itemReturnOf: vi.fn(() => ({
      item: BEACH_PARASOL_ITEM,
      dimension: asDimensionId("overworld"),
      at,
    })),
    returnItem: giveItemReturn,
    remove,
    showTaken: vi.fn(),
    showHitsLeft: vi.fn(),
  } as never);
  const paint = new Repaint<ParasolId>({
    paintOf: () => "white",
    defaultPaintOf: () => "white",
    setPaint,
    consumeDye: vi.fn(),
    playPaintSound: vi.fn(),
    isCreative: () => false,
  });
  registerParasolHits(takeBack, paint);
  const hit = () =>
    fakeBedrock.events.fire("world.afterEvents.entityHitEntity", {
      damagingEntity: Object.assign(Object.create(Player.prototype), {
        id: "player",
        isValid: true,
      }),
      hitEntity: { isValid: true, id: "parasol", typeId: BEACH_PARASOL },
    });
  fakeBedrock.tick = 1;
  game.dye = true;
  hit();
  game.dye = false;
  hit();
  hit();
  const flush = () => {
    for (const run of pending.splice(0)) run();
  };
  expect(setPaint).not.toHaveBeenCalled();
  flush();
  expect(setPaint).toHaveBeenCalledTimes(1);
  fakeBedrock.tick++;
  hit();
  flush();
  expect(remove).not.toHaveBeenCalled();
  fakeBedrock.tick++;
  hit();
  expect(remove).not.toHaveBeenCalled();
  flush();
  expect(remove).toHaveBeenCalledTimes(1);
  expect(spawnItem).toHaveBeenCalledExactlyOnceWith(
    { typeId: BEACH_PARASOL_ITEM, amount: 1 },
    at,
  );
});
