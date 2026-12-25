import { system } from "@minecraft/server";
import type { SpawnGlass } from "../../../../application/build/spawnGlass";
import { cellOf } from "../../../../domain/shared/cells";
import type { Debounces } from "../../../../domain/shared/debounce";
import {
  asDimensionId,
  asPlayerId,
  type PlayerId,
} from "../../../../domain/shared/ids";
import type { SwitchTarget } from "../../../shared/switches/switchRouter";

export function spawnGlassTarget({
  spawnGlass,
  debounce,
}: {
  spawnGlass: Pick<SpawnGlass, "execute">;
  debounce: Debounces<PlayerId>;
}): SwitchTarget {
  return {
    claimsItemUse: () => true,
    claimsBlockPress: () => true,
    claimsEntityPress: () => false,
    switchFor(player) {
      const playerId = asPlayerId(player.id);
      if (!debounce.press(playerId, system.currentTick)) return;
      spawnGlass.execute({
        playerId,
        dimensionId: asDimensionId(player.dimension.id),
        cell: cellOf(player.location),
      });
    },
  };
}
