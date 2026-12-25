import { system, world } from "@minecraft/server";
import type { RecheckToolboxNearby } from "../../../application/toolbox/recheckToolboxNearby";
import { asPlayerId } from "../../../domain/shared/ids";

export function registerToolboxPickup(
  recheck: RecheckToolboxNearby,
  toolboxType: string,
): void {
  // The pack requests 2.2.0, which does not declare this signal (first declared in 2.6.0).
  // Guard the subscription so the pack loads if the engine omits it.
  world.afterEvents.entityItemPickup?.subscribe(
    ({ entity }) => {
      if (entity.typeId !== "minecraft:player") return;
      const pickerId = asPlayerId(entity.id);
      system.run(() => recheck.run(pickerId));
    },
    { itemFilter: { includeTypes: [toolboxType] } },
  );
}
