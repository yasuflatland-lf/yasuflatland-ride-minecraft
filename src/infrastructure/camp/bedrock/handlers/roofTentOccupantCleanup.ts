import { system, world } from "@minecraft/server";
import type { WatchRoofTentOccupants } from "../../../../application/camp/watchRoofTentOccupants";
import { asPlayerId } from "../../../../domain/shared/ids";

export function registerRoofTentOccupantCleanup(
  watch: WatchRoofTentOccupants,
): void {
  world.afterEvents.playerLeave.subscribe((ev) =>
    watch.playerGone(asPlayerId(ev.playerId)),
  );
  world.afterEvents.entityDie.subscribe((ev) => {
    if (ev.deadEntity.typeId === "minecraft:player")
      watch.playerGone(asPlayerId(ev.deadEntity.id));
  });
  world.afterEvents.playerDimensionChange.subscribe((ev) =>
    watch.playerGone(asPlayerId(ev.player.id)),
  );
  system.runInterval(() => watch.tick(), 1);
}
