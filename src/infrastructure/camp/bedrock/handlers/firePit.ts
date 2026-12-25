import { system } from "@minecraft/server";
import type { FirePitActions } from "../../../../application/camp/firePit";
import { asFirePitId, type FirePitId } from "../../../../domain/camp/firePit";
import type { PlayerId } from "../../../../domain/shared/ids";
import { allDimensions } from "../../../shared/engine/dimensions";
import { subscribeGearInteract } from "../../../shared/gear/gearInteract";
import {
  FIRE_PIT_IGNITER_ITEM,
  FIRE_PIT_ITEM,
  FIRE_PIT_LIT_PROPERTY,
  FIRE_PIT_TYPE,
} from "../../identifiers";
import { registerPlaceableEntity } from "./placeable";

export function toggleFirePitWithItem(
  actions: FirePitActions,
  id: FirePitId,
  player: PlayerId | undefined,
  heldItem: string | undefined,
  slot: number,
): void {
  actions.toggle(id, player, heldItem === FIRE_PIT_IGNITER_ITEM, slot);
}

export function registerFirePit(actions: FirePitActions): void {
  registerPlaceableEntity({
    itemId: FIRE_PIT_ITEM,
    entityTypeIds: new Set([FIRE_PIT_TYPE]),
    canUseBlock: (dimension, block, face) =>
      actions.canUseBlock(dimension, block, face),
    place: (ctx) => actions.place(ctx),
    hit: ({ entity, player, tick }) =>
      actions.hit(asFirePitId(entity.id), player, tick),
  });
  subscribeGearInteract({
    typeIds: new Set([FIRE_PIT_TYPE]),
    skipCancelled: true,
    run: (press) =>
      toggleFirePitWithItem(
        actions,
        asFirePitId(press.entityId),
        press.playerId,
        press.heldItem,
        press.slot,
      ),
  });
  system.runInterval(() => {
    for (const dimension of allDimensions()) {
      for (const pit of dimension.getEntities({ type: FIRE_PIT_TYPE })) {
        if (pit.getProperty(FIRE_PIT_LIT_PROPERTY) !== true) continue;
        const at = pit.location;
        dimension.spawnParticle("minecraft:basic_flame_particle", {
          x: at.x - 0.17,
          y: at.y + 0.63,
          z: at.z,
        });
        dimension.spawnParticle("minecraft:basic_flame_particle", {
          x: at.x + 0.15,
          y: at.y + 0.75,
          z: at.z + 0.08,
        });
        dimension.spawnParticle("minecraft:basic_smoke_particle", {
          x: at.x,
          y: at.y + 0.97,
          z: at.z,
        });
      }
    }
  }, 4);
}
