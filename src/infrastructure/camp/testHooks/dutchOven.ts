import { ScriptEventSource, system, world } from "@minecraft/server";
import type { HitDutchOven } from "../../../application/camp/hitDutchOven";
import { campTableLegacySpot } from "../../../application/camp/hostedKind";
import type { PlaceDutchOvenOnFirePit } from "../../../application/camp/placeDutchOvenOnFirePit";
import type { PlaceItemOnTop } from "../../../application/camp/placeItemOnTop";
import type { ToggleDutchOvenLid } from "../../../application/camp/toggleDutchOvenLid";
import { asDutchOvenId } from "../../../domain/camp/dutchOven";
import { asFirePitId } from "../../../domain/camp/firePit";
import { asTableId, type TableId } from "../../../domain/camp/table";
import type { LocalPoint } from "../../../domain/shared/tableTop";
import type { TopHostRegistry } from "../../shared/gear/tableTop/registry";
import { TEST_PLACER } from "../../shared/testHooks/freePayment";
import { setOvenHost } from "../bedrock/bedrockDutchOvenWorld";
import { DUTCH_OVEN_TYPE } from "../identifiers";
import { placeTestItemOnTable, placeTestItemOnTop } from "./hostedOnTop";
import {
  TEST_DUTCH_OVEN_HIT_EVENT,
  TEST_DUTCH_OVEN_HOST_EVENT,
  TEST_DUTCH_OVEN_ON_PIT_EVENT,
  TEST_DUTCH_OVEN_ON_TABLE_EVENT,
  TEST_DUTCH_OVEN_ON_TOP_EVENT,
  TEST_DUTCH_OVEN_SIMMER_EVENT,
} from "./identifiers";
import { testTableTopRequest } from "./tableTopAim";

/** Reads `<table> <0|1>` as an old spot, or `<table> <x> <z>` as local pixels. */
function testTableRequest(
  message: string,
): { table: TableId; aim: LocalPoint } | undefined {
  const [table, spot, ...rest] = message.trim().split(/\s+/);
  if (table && rest.length === 0 && /^[01]$/.test(spot ?? "")) {
    const aim = campTableLegacySpot(Number(spot));
    return aim ? { table: asTableId(table), aim } : undefined;
  }
  return testTableTopRequest(message);
}

export function registerTestDutchOven(
  useCases: { toggleLid: ToggleDutchOvenLid; hit: HitDutchOven },
  registry: TopHostRegistry,
  placement: { onFirePit: PlaceDutchOvenOnFirePit; onTop: PlaceItemOnTop },
): void {
  system.afterEvents.scriptEventReceive.subscribe((ev) => {
    if (ev.sourceType !== ScriptEventSource.Server) return;
    if (ev.id === TEST_DUTCH_OVEN_ON_TOP_EVENT) {
      placeTestItemOnTop(ev.message, registry, placement.onTop);
      return;
    }
    if (ev.id === TEST_DUTCH_OVEN_ON_TABLE_EVENT) {
      const request = testTableRequest(ev.message);
      if (request) placeTestItemOnTable(request, registry, placement.onTop);
      return;
    }
    if (ev.id === TEST_DUTCH_OVEN_HOST_EVENT) {
      const parts = ev.message.trim().split(/\s+/);
      const [ovenId, marker] = parts;
      const oven = ovenId ? world.getEntity(ovenId) : undefined;
      if (parts.length === 2 && marker && oven?.typeId === DUTCH_OVEN_TYPE)
        setOvenHost(oven, marker, false);
      return;
    }
    if (ev.id === TEST_DUTCH_OVEN_ON_PIT_EVENT) {
      const pit = ev.message.trim();
      if (pit)
        placement.onFirePit.execute({
          player: TEST_PLACER,
          pit: asFirePitId(pit),
          slot: 0,
        });
      return;
    }
    if (
      ev.id !== TEST_DUTCH_OVEN_SIMMER_EVENT &&
      ev.id !== TEST_DUTCH_OVEN_HIT_EVENT
    )
      return;
    const entity = world.getEntity(ev.message);
    if (entity?.typeId !== DUTCH_OVEN_TYPE) return;
    if (ev.id === TEST_DUTCH_OVEN_HIT_EVENT) {
      useCases.hit.execute(
        asDutchOvenId(entity.id),
        undefined,
        system.currentTick,
      );
    } else {
      useCases.toggleLid.execute(asDutchOvenId(entity.id), system.currentTick);
    }
  });
}
