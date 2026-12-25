import { type Entity, type Player, system, world } from "@minecraft/server";
import { asPlayerId, type PlayerId } from "../../../domain/shared/ids";
import { TickScopedSet } from "../../../domain/shared/tickScoped";

interface GearPress {
  readonly entityId: string;
  readonly playerId: PlayerId;
  readonly player: Player;
  readonly heldItem: string | undefined;
  readonly slot: number;
}

export function subscribeGearInteract<Action extends string = never>(options: {
  readonly typeIds: ReadonlySet<string>;
  readonly skipCancelled?: boolean;
  // A read-only claim may name the action so it survives changes before system.run.
  claims?(target: Entity, player: Player): boolean | Action;
  run(press: GearPress, target: Entity, action?: Action): void;
}): void {
  const requested = new TickScopedSet<PlayerId>();
  world.beforeEvents.playerInteractWithEntity.subscribe((ev) => {
    const { target, player } = ev;
    if (!options.typeIds.has(target.typeId)) return;
    if (options.skipCancelled && ev.cancel) return;
    const action = options.claims?.(target, player) ?? true;
    if (action === false) return;
    ev.cancel = true;
    const playerId = asPlayerId(player.id);
    if (!requested.add(system.currentTick, playerId)) return;
    const press: GearPress = {
      entityId: target.id,
      playerId,
      player,
      heldItem: ev.itemStack?.typeId,
      slot: player.selectedSlotIndex,
    };
    system.run(() => {
      if (action === true) options.run(press, target);
      else options.run(press, target, action);
    });
  });
}
