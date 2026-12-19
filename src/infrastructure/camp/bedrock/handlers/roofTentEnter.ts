import { type Entity, Player, system, world } from "@minecraft/server";
import type { EnterRoofTent } from "../../../../application/camp/enterRoofTent";
import type { RoofTentOccupantWorld } from "../../../../application/camp/ports/roofTentOccupant";
import { asRoofTentId, type RoofTentId } from "../../../../domain/camp/ids";
import {
  afterMenu,
  FIRST_MENU_POLL,
  pollMenu,
} from "../../../../domain/camp/roofTent/menuPoll";
import { ROOF_TENT_SPEC } from "../../../../domain/camp/spec";
import { asPlayerId, type PlayerId } from "../../../../domain/shared/ids";
import { TickScopedSet } from "../../../../domain/shared/tickScoped";
import { distance3 } from "../../../../domain/shared/vec";
import { heldDye } from "../../../shared/dyes";
import {
  ROOF_TENT_SEATED_HINT,
  ROOF_TENT_SNEAK_HINT,
  ROOF_TENT_TYPE,
} from "../../identifiers";
import type { RoofTentMenuResult } from "./roofTentMenu";

export interface RoofTentFootAccess {
  hostOf(tent: Entity): string | undefined;
  tentOfHost(hostId: string): Entity | undefined;
  loadedTents(): Entity[];
  canSeeEntryHint(tent: Entity, player: Player): boolean;
  atFoot(tent: Entity, player: Player): boolean;
}

export function registerRoofTentEnter(
  enter: EnterRoofTent,
  occupants: RoofTentOccupantWorld,
  showMenu: (player: Player, tentId: RoofTentId) => Promise<RoofTentMenuResult>,
  track: (playerId: PlayerId, tentId: RoofTentId) => void,
  entranceReach: (tent: Entity, player: Player) => boolean,
  foot: RoofTentFootAccess,
): void {
  const pressed = new TickScopedSet<PlayerId>();
  const disarmed = new Set<PlayerId>();
  const hintedAt = new Map<PlayerId, number>();
  const entries = new Map<PlayerId, object>();
  const openAfterSeating = (player: Player, tentId: RoofTentId): void => {
    const playerId = asPlayerId(player.id);
    const entry = {};
    entries.set(playerId, entry);
    let state = FIRST_MENU_POLL;
    const current = () =>
      player.isValid &&
      entries.get(playerId) === entry &&
      occupants.occupantOf(tentId) === playerId;
    const finish = (hint: boolean) => {
      if (!current()) return;
      entries.delete(playerId);
      if (hint)
        player.onScreenDisplay.setActionBar({
          translate: ROOF_TENT_SEATED_HINT,
        });
    };
    const poll = async (): Promise<void> => {
      if (!current()) {
        if (entries.get(playerId) === entry) entries.delete(playerId);
        return;
      }
      let step = pollMenu(state, occupants.isSeated(playerId, tentId));
      if (step.kind === "open") {
        const result = await showMenu(player, tentId);
        if (!current()) {
          if (entries.get(playerId) === entry) entries.delete(playerId);
          return;
        }
        step = afterMenu(step.poll, result);
      }
      if (step.kind === "finish") {
        finish(step.hint);
        return;
      }
      state = step.poll;
      system.runTimeout(poll, ROOF_TENT_SPEC.menuPollTicks);
    };
    system.runTimeout(poll, ROOF_TENT_SPEC.menuPollTicks);
  };
  const enterAndTrack = (player: Player, tentId: RoofTentId): void => {
    const playerId = asPlayerId(player.id);
    if (enter.execute({ playerId, tentId })) {
      disarmed.add(playerId);
      track(playerId, tentId);
      openAfterSeating(player, tentId);
    }
  };
  const deferEntry = (
    player: Player,
    target: Entity,
    fromFoot: boolean,
  ): void => {
    const playerId = asPlayerId(player.id);
    if (!pressed.add(system.currentTick, playerId)) return;
    system.run(() => {
      if (!player.isValid || !target.isValid || heldDye(player)) return;
      const tentId = asRoofTentId(target.id);
      if (fromFoot) {
        if (player.isSneaking && foot.atFoot(target, player))
          enterAndTrack(player, tentId);
        return;
      }
      if (occupants.occupantOf(tentId) === playerId) {
        track(playerId, tentId);
        void showMenu(player, tentId);
        return;
      }
      if (player.dimension.id !== target.dimension.id) return;
      const a = player.location;
      const b = target.location;
      if (
        distance3(a, b) > ROOF_TENT_SPEC.interactReach &&
        !entranceReach(target, player)
      )
        return;
      if (!player.isSneaking) {
        player.onScreenDisplay.setActionBar({
          translate: ROOF_TENT_SNEAK_HINT,
        });
        return;
      }
      enterAndTrack(player, tentId);
    });
  };
  world.afterEvents.itemUse.subscribe(({ source }) => {
    if (!(source instanceof Player) || !source.isValid) return;
    const playerId = asPlayerId(source.id);
    const tent = foot
      .loadedTents()
      .find(
        (tent) =>
          tent.isValid &&
          occupants.occupantOf(asRoofTentId(tent.id)) === playerId,
      );
    if (tent && occupants.isSeated(playerId, asRoofTentId(tent.id)) === true)
      void showMenu(source, asRoofTentId(tent.id));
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
      if (!player.isSneaking || nearby.length === 0) disarmed.delete(playerId);
      if (player.getComponent?.("minecraft:riding") !== undefined) continue;
      if (!player.isSneaking) {
        const lastHint = hintedAt.get(playerId);
        if (
          tents.some((tent) => foot.canSeeEntryHint(tent, player)) &&
          (lastHint === undefined ||
            system.currentTick - lastHint >= ROOF_TENT_SPEC.entryHintTicks)
        ) {
          player.onScreenDisplay.setActionBar({
            translate: ROOF_TENT_SNEAK_HINT,
          });
          hintedAt.set(playerId, system.currentTick);
        }
        continue;
      }
      if (disarmed.has(playerId)) continue;
      const tent = nearby.find(
        (tent) => occupants.occupantOf(asRoofTentId(tent.id)) === undefined,
      );
      if (tent && pressed.add(system.currentTick, playerId))
        enterAndTrack(player, asRoofTentId(tent.id));
    }
  }, ROOF_TENT_SPEC.footPollTicks);
}
