import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { TakeBackFurniture } from "../../../src/application/resort/takeBackFurniture";
import {
  FURNITURE_SPEC,
  type FurnitureKind,
} from "../../../src/domain/resort/furniture";
import { asFurnitureId } from "../../../src/domain/resort/ids";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { fakeFurnitureWorld } from "./fakeFurnitureWorld";

describe.each(Object.keys(FURNITURE_SPEC) as FurnitureKind[])("%s", (kind) => {
  const spec = FURNITURE_SPEC[kind];
  it("clears the top, removes the entity, returns the item and announces", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 10000 }),
        fc.integer({ min: 1, max: spec.recovery.resetTicks }),
        (now, gap) => {
          const world = fakeFurnitureWorld(kind);
          const take = new TakeBackFurniture(world);
          const id = asFurnitureId("p");
          const player = asPlayerId("hitter");
          take.hit({ id, player, now });
          take.hit({ id, player, now: now + gap });
          expect(world.remove).not.toHaveBeenCalled();
          expect(world.showHitsLeft.mock.calls).toEqual([
            [player, 2],
            [player, 1],
          ]);
          take.hit({ id, player, now: now + gap * 2 });
          expect(world.itemReturnOf).toHaveBeenCalledExactlyOnceWith(
            id,
            player,
          );
          expect(world.returnItem).toHaveBeenCalledOnce();
          expect(world.clearTop).toHaveBeenCalledExactlyOnceWith(id);
          expect(world.remove).toHaveBeenCalledExactlyOnceWith(id);
          expect(world.showTaken).toHaveBeenCalledExactlyOnceWith(player);
          expect(world.clearTop).toHaveBeenCalledBefore(world.remove);
          expect(world.remove).toHaveBeenCalledBefore(world.returnItem);
          expect(world.returnItem).toHaveBeenCalledBefore(world.showTaken);
        },
      ),
    );
  });

  it("refused hits leave the counter unchanged for either reason", async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom(
          "occupied" as const,
          "somethingOnTop" as const,
          "blockAboveTop" as const,
        ),
        fc.integer({ min: 1, max: 10 }),
        (reason, refusedHits) => {
          const world = fakeFurnitureWorld(kind);
          const take = new TakeBackFurniture(world);
          const cmd = {
            id: asFurnitureId("chair"),
            player: asPlayerId("p"),
            now: 0,
          };
          take.hit(cmd);
          world.isOccupied.mockReturnValue(reason === "occupied");
          world.somethingOnTop.mockReturnValue(reason === "somethingOnTop");
          world.blockAboveTop.mockReturnValue(reason === "blockAboveTop");
          for (let now = 1; now <= refusedHits; now++)
            take.hit({ ...cmd, now });
          expect(world.showRefused).toHaveBeenCalledTimes(refusedHits);
          expect(world.showRefused).toHaveBeenLastCalledWith(
            cmd.player,
            reason === "blockAboveTop" ? "somethingOnTop" : reason,
          );
          expect(world.showHitsLeft).toHaveBeenCalledTimes(1);
          expect(world.returnItem).not.toHaveBeenCalled();
          world.isOccupied.mockReturnValue(false);
          world.somethingOnTop.mockReturnValue(false);
          world.blockAboveTop.mockReturnValue(false);
          take.hit({ ...cmd, now: refusedHits + 1 });
          expect(world.showHitsLeft).toHaveBeenLastCalledWith(cmd.player, 1);
          take.hit({ ...cmd, now: refusedHits + 2 });
          expect(world.itemReturnOf).toHaveBeenCalledExactlyOnceWith(
            cmd.id,
            cmd.player,
          );
          expect(world.returnItem).toHaveBeenCalledOnce();
        },
      ),
    );
  });

  it("ignores furniture that no longer exists", () => {
    const world = fakeFurnitureWorld(kind);
    world.kindOf.mockReturnValue(undefined);
    new TakeBackFurniture(world).hit({
      id: asFurnitureId("missing"),
      player: asPlayerId("p"),
      now: 0,
    });
    expect(world.showHitsLeft).not.toHaveBeenCalled();
    expect(world.showRefused).not.toHaveBeenCalled();
    expect(world.returnItem).not.toHaveBeenCalled();
  });
});
