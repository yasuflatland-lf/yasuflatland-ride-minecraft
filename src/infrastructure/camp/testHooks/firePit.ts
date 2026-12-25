import { ScriptEventSource, system, world } from "@minecraft/server";
import type { HitFirePit } from "../../../application/camp/hitFirePit";
import type { ToggleFirePit } from "../../../application/camp/toggleFirePit";
import { asFirePitId } from "../../../domain/camp/firePit";
import { toggleFirePitWithItem } from "../bedrock/handlers/firePit";
import { FIRE_PIT_IGNITER_ITEM, FIRE_PIT_TYPE } from "../identifiers";
import { TEST_FIRE_PIT_EVENT, TEST_FIRE_PIT_HIT_EVENT } from "./identifiers";

export function registerTestFirePit(useCases: {
  toggle: ToggleFirePit;
  hit: HitFirePit;
}): void {
  system.afterEvents.scriptEventReceive.subscribe((ev) => {
    if (ev.sourceType !== ScriptEventSource.Server) return;
    if (ev.id !== TEST_FIRE_PIT_EVENT && ev.id !== TEST_FIRE_PIT_HIT_EVENT)
      return;
    const entity = world.getEntity(ev.message);
    if (entity?.typeId !== FIRE_PIT_TYPE) return;
    const id = asFirePitId(entity.id);
    if (ev.id === TEST_FIRE_PIT_HIT_EVENT) {
      useCases.hit.execute(id, undefined, system.currentTick);
    } else {
      toggleFirePitWithItem(
        useCases.toggle,
        id,
        undefined,
        FIRE_PIT_IGNITER_ITEM,
        0,
      );
    }
  });
}
