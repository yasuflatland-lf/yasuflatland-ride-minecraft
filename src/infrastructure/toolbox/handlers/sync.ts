import { type Player, system, world } from "@minecraft/server";
import type { SyncToolbox } from "../../../application/toolbox/syncToolbox";
import { asPlayerId } from "../../../domain/shared/ids";

export function registerToolboxSync(sync: SyncToolbox): void {
  const schedule = ({ player }: { player: Player }) => {
    const playerId = asPlayerId(player.id);
    system.run(() => sync.run(playerId));
  };
  world.afterEvents.playerSpawn.subscribe(schedule);
  world.afterEvents.playerGameModeChange.subscribe(schedule);
}
