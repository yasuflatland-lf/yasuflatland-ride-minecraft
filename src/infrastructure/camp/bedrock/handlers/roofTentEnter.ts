import { type Entity, Player, system, world } from "@minecraft/server";
import type { OpenRoofTentMenu } from "../../../../application/camp/openRoofTentMenu";
import type { RoofTentEntry } from "../../../../application/camp/roofTentEntry";
import { asRoofTentId } from "../../../../domain/camp/ids";
import { ROOF_TENT_SPEC } from "../../../../domain/camp/spec";
import { asPlayerId } from "../../../../domain/shared/ids";
import { distance3 } from "../../../../domain/shared/vec";
import { heldDye } from "../../../shared/dyes";
import { opensOwnForm } from "../../../shared/forms/formItem";
import { ROOF_TENT_TYPE } from "../../identifiers";

export interface RoofTentFootAccess {
  hostOf(tent: Entity): string | undefined;
  tentOfHost(hostId: string): Entity | undefined;
  loadedTents(): Entity[];
  canSeeEntryHint(tent: Entity, player: Player): boolean;
  atFoot(tent: Entity, player: Player): boolean;
}

export function registerRoofTentEnter(
  entry: RoofTentEntry,
  menu: OpenRoofTentMenu,
  entranceReach: (tent: Entity, player: Player) => boolean,
  foot: RoofTentFootAccess,
): void {
  const deferEntry = (
    player: Player,
    target: Entity,
    fromFoot: boolean,
  ): void => {
    const playerId = asPlayerId(player.id);
    if (!entry.claimPress(playerId, system.currentTick)) return;
    system.run(() => {
      if (!player.isValid || !target.isValid || heldDye(player)) return;
      const tentId = asRoofTentId(target.id);

      entry.press({
        playerId,
        tentId,
        fromFoot,
        sneaking: player.isSneaking,
        atFoot: fromFoot && foot.atFoot(target, player),
        inReach:
          !fromFoot &&
          player.dimension.id === target.dimension.id &&
          (distance3(player.location, target.location) <=
            ROOF_TENT_SPEC.interactReach ||
            entranceReach(target, player)),
      });
    });
  };
  world.afterEvents.itemUse.subscribe(({ source, itemStack }) => {
    if (!(source instanceof Player) || !source.isValid) return;
    menu.onItemUse(asPlayerId(source.id), opensOwnForm(itemStack.typeId));
  });
  world.beforeEvents.playerInteractWithEntity.subscribe((ev) => {
    const { player, target } = ev;
    if (heldDye(player)) return;
    if (target.typeId === ROOF_TENT_TYPE) {
      ev.cancel = true;
      deferEntry(player, target, false);
      return;
    }
    const tent = foot.tentOfHost(target.id);
    if (!tent || !player.isSneaking || !foot.atFoot(tent, player)) return;
    ev.cancel = true;
    deferEntry(player, tent, true);
  });
  system.runInterval(() => {
    const tents = foot.loadedTents();
    for (const player of world.getAllPlayers()) {
      const playerId = asPlayerId(player.id);
      const nearby = tents.filter((tent) => foot.atFoot(tent, player));

      const sneaking = player.isSneaking;
      const riding = player.getComponent?.("minecraft:riding") !== undefined;
      entry.pollFoot({
        playerId,
        tentsAtFoot: nearby.map((tent) => asRoofTentId(tent.id)),
        sneaking,
        riding,
        seesHint:
          !sneaking &&
          !riding &&
          tents.some((tent) => foot.canSeeEntryHint(tent, player)),
        tick: system.currentTick,
      });
    }
  }, ROOF_TENT_SPEC.footPollTicks);
}
