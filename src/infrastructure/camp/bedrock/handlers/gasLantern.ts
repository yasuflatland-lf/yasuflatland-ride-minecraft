import { system, world } from "@minecraft/server";
import type { HitGasLantern } from "../../../../application/camp/hitGasLantern";
import type { PlaceGasLantern } from "../../../../application/camp/placeGasLantern";
import type { PlaceItemOnTop } from "../../../../application/camp/placeItemOnTop";
import type { SwitchGasLantern } from "../../../../application/camp/switchGasLantern";
import { asGasLanternId } from "../../../../domain/camp/gasLantern";
import { GAS_LANTERN_SPEC } from "../../../../domain/camp/spec";
import type { PlayerId } from "../../../../domain/shared/ids";
import { TickScopedSet } from "../../../../domain/shared/tickScoped";
import { heldTypeId } from "../../../shared/engine/heldItem";
import {
  type PlaceHostedOnTop,
  registerHostedOnTop,
} from "../../../shared/gear/tableTop/hosted";
import type { TopHostRegistry } from "../../../shared/gear/tableTop/registry";
import { HEADLIGHT_SWITCH_TYPE } from "../../../shared/identifiers";
import { GAS_LANTERN_ITEM, GAS_LANTERN_TYPE } from "../../identifiers";
import type { BedrockGasLanternWorld } from "../bedrockGasLanternWorld";
import { registerPlaceableEntity } from "./placeable";

export function registerGasLantern(
  useCases: {
    place: PlaceGasLantern;
    onTop: PlaceItemOnTop;
    switchLantern: SwitchGasLantern;
    hit: HitGasLantern;
  },
  lanternWorld: BedrockGasLanternWorld,
  registry: TopHostRegistry,
): PlaceHostedOnTop {
  system.runInterval(
    () => lanternWorld.relayLoaded(),
    GAS_LANTERN_SPEC.lightTicks,
  );
  const placements = new TickScopedSet<PlayerId>();
  const placeOnTop = registerHostedOnTop({
    itemId: GAS_LANTERN_ITEM,
    placeOnTop: (surface, cmd) => useCases.onTop.execute(surface, cmd),
    registry,
    placements,
  });
  registerPlaceableEntity({
    itemId: GAS_LANTERN_ITEM,
    entityTypeIds: new Set([GAS_LANTERN_TYPE]),
    canUseBlock: (dimension, block, face) =>
      useCases.place.canUseBlock(dimension, block, face),
    place: (ctx) => useCases.place.execute(ctx),
    hit: ({ entity, attacker, player, tick }) => {
      if (heldTypeId(attacker) === HEADLIGHT_SWITCH_TYPE) {
        useCases.switchLantern.execute(asGasLanternId(entity.id), tick);
        return;
      }
      useCases.hit.execute(asGasLanternId(entity.id), player, tick);
    },
    placements,
  });
  world.beforeEvents.playerInteractWithEntity.subscribe((ev) => {
    if (placeOnTop(ev.player, ev.target, ev)) ev.cancel = true;
  });
  world.beforeEvents.playerInteractWithEntity.subscribe((ev) => {
    if (
      ev.target.typeId !== GAS_LANTERN_TYPE ||
      ev.itemStack?.typeId === HEADLIGHT_SWITCH_TYPE
    )
      return;
    ev.cancel = true;
    const id = ev.target.id;
    system.run(() =>
      useCases.switchLantern.execute(asGasLanternId(id), system.currentTick),
    );
  });
  return placeOnTop;
}
