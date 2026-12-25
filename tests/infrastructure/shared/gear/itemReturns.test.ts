import type { Entity } from "@minecraft/server";
import * as fc from "fast-check";
import { beforeEach, expect, it, vi } from "vitest";
import {
  giveItemReturn,
  itemReturnAt,
} from "../../../../src/infrastructure/shared/gear/itemReturns";
import { fakeBedrock, resetFakeBedrock } from "../../../support/fakeBedrock";

const { world } = fakeBedrock;

vi.mock("@minecraft/server", async () =>
  (await import("../../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => resetFakeBedrock());

it("drops one matching stack at the saved place without consulting players", () => {
  const coordinate = fc.double({ noNaN: true, noDefaultInfinity: true });
  fc.assert(
    fc.property(
      fc.string(),
      fc.record({ x: coordinate, y: coordinate, z: coordinate }),
      fc.string(),
      fc.boolean(),
      (id, location, item, online) => {
        vi.clearAllMocks();
        const players = online
          ? [{ typeId: "minecraft:player", isValid: true }]
          : [];
        world.getEntity.mockReturnValue(players[0]);
        world.getPlayers.mockReturnValue(players);
        world.getAllPlayers.mockReturnValue(players);
        const spawnItem = vi.fn();
        world.getDimension.mockReturnValue({ spawnItem });
        const source = {
          dimension: { id },
          location: { ...location },
        } as Entity;
        const drop = itemReturnAt(source, item);
        expect(drop.at).not.toBe(source.location);
        giveItemReturn(drop);
        expect(world.getDimension).toHaveBeenCalledExactlyOnceWith(id);
        expect(spawnItem).toHaveBeenCalledExactlyOnceWith(
          { typeId: item, amount: 1 },
          location,
        );
        expect(world.getEntity).not.toHaveBeenCalled();
        expect(world.getPlayers).not.toHaveBeenCalled();
        expect(world.getAllPlayers).not.toHaveBeenCalled();
      },
    ),
  );
});
