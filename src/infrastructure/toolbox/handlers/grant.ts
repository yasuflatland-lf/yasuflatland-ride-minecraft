import { type Player, system, world } from "@minecraft/server";
import type { GrantToolbox } from "../../../application/toolbox/grantToolbox";
import { asPlayerId } from "../../../domain/shared/ids";

export function registerToolboxGrant(grant: GrantToolbox): void {
  const schedule = ({ player }: { player: Player }) => {
    const playerId = asPlayerId(player.id);
    system.run(() => grant.run(playerId));
  };
  world.afterEvents.playerSpawn.subscribe(schedule);
  world.afterEvents.playerGameModeChange.subscribe(schedule);
}
