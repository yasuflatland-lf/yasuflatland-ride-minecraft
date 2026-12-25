import {
  type Player,
  ScriptEventSource,
  system,
  world,
} from "@minecraft/server";
import type { BedrockTapTargets } from "../bedrock/bedrockTapTargets";
import { BUILD_NAMESPACE, TAP_TARGET_TYPE } from "../identifiers";
import { TEST_TAP_TARGET_EVENT } from "./identifiers";

// Script cannot emit entity hit events, so the scenario calls the press handler directly.
export function registerTestTapTarget(
  targets: BedrockTapTargets,
  press: (player: Player, targetId: string) => void,
): void {
  system.afterEvents.scriptEventReceive.subscribe(
    (ev) => {
      if (
        ev.sourceType !== ScriptEventSource.Server ||
        ev.id !== TEST_TAP_TARGET_EVENT
      )
        return;
      const player = world
        .getAllPlayers()
        .find((p) => p.name === ev.message.trim());
      if (!player?.isValid) return;
      const target = player.dimension
        .getEntities({ type: TAP_TARGET_TYPE })
        .find((entity) => targets.ownerOf(entity.id)?.playerId === player.id);
      if (target) press(player, target.id);
    },
    { namespaces: [BUILD_NAMESPACE] },
  );
}
