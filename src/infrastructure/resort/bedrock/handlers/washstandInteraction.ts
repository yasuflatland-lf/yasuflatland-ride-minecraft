import { system } from "@minecraft/server";
import type { UseWashstand } from "../../../../application/resort/useWashstand";
import { asFurnitureId } from "../../../../domain/resort/ids";
import { subscribeGearInteract } from "../../../shared/gear/gearInteract";
import { FURNITURE_IDS } from "../../identifiers";

export function registerWashstandInteraction(useCase: UseWashstand): void {
  subscribeGearInteract({
    typeIds: new Set([FURNITURE_IDS.washstand.entity]),
    run: (press) =>
      useCase.execute({
        id: asFurnitureId(press.entityId),
        now: system.currentTick,
      }),
  });
}
