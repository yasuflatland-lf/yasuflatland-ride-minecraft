import { system } from "@minecraft/server";
import type { UseToilet } from "../../../../application/resort/useToilet";
import { asFurnitureId } from "../../../../domain/resort/ids";
import { subscribeGearInteract } from "../../../shared/gear/gearInteract";
import { FURNITURE_IDS } from "../../identifiers";

export function registerToiletInteraction(useCase: UseToilet): void {
  subscribeGearInteract({
    typeIds: new Set([FURNITURE_IDS.toilet.entity]),
    run: (press) =>
      useCase.execute({
        id: asFurnitureId(press.entityId),
        player: press.playerId,
        now: system.currentTick,
      }),
  });
}
