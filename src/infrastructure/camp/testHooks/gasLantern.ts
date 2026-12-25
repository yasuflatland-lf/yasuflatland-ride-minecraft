import { ScriptEventSource, system, world } from "@minecraft/server";
import type { HitGasLantern } from "../../../application/camp/hitGasLantern";
import type { PlaceItemOnTop } from "../../../application/camp/placeItemOnTop";
import type { SwitchGasLantern } from "../../../application/camp/switchGasLantern";
import { asGasLanternId } from "../../../domain/camp/gasLantern";
import type { TopHostRegistry } from "../../shared/gear/tableTop/registry";
import { GAS_LANTERN_TYPE } from "../identifiers";
import { placeTestItemOnTable, placeTestItemOnTop } from "./hostedOnTop";
import {
  TEST_GAS_LANTERN_EVENT,
  TEST_GAS_LANTERN_HIT_EVENT,
  TEST_GAS_LANTERN_ON_TABLE_EVENT,
  TEST_GAS_LANTERN_ON_TOP_EVENT,
} from "./identifiers";
import { testTableTopRequest } from "./tableTopAim";

export function registerTestGasLantern(
  useCases: { switchLantern: SwitchGasLantern; hit: HitGasLantern },
  registry: TopHostRegistry,
  placement: PlaceItemOnTop,
): void {
  system.afterEvents.scriptEventReceive.subscribe((ev) => {
    if (ev.sourceType !== ScriptEventSource.Server) return;
    if (ev.id === TEST_GAS_LANTERN_ON_TOP_EVENT) {
      placeTestItemOnTop(ev.message, registry, placement);
      return;
    }
    if (ev.id === TEST_GAS_LANTERN_ON_TABLE_EVENT) {
      const request = testTableTopRequest(ev.message);
      if (request) placeTestItemOnTable(request, registry, placement);
      return;
    }
    if (
      ev.id !== TEST_GAS_LANTERN_HIT_EVENT &&
      ev.id !== TEST_GAS_LANTERN_EVENT
    )
      return;
    const entity = world.getEntity(ev.message);
    if (entity?.typeId !== GAS_LANTERN_TYPE) return;
    if (ev.id === TEST_GAS_LANTERN_EVENT) {
      useCases.switchLantern.execute(
        asGasLanternId(entity.id),
        system.currentTick,
      );
      return;
    }
    useCases.hit.execute(
      asGasLanternId(entity.id),
      undefined,
      system.currentTick,
    );
  });
}
