import { type Entity, type Player, system, world } from "@minecraft/server";
import { asPlayerId, type PlayerId } from "../../../domain/shared/ids";
import type { FormGuard } from "./formGuard";

const formItems = new Set<string>();

export function declareFormItem(typeId: string): void {
  formItems.add(typeId);
}

export function opensOwnForm(typeId: string | undefined): boolean {
  return typeId !== undefined && formItems.has(typeId);
}

interface FormItem {
  readonly typeId: string;
  readonly guard: FormGuard;
  open(playerId: PlayerId): Promise<unknown>;
  /** Asked for a press on an entity. Omitted: entity presses are left alone. */
  claimsEntityPress?(player: Player, target: Entity): boolean;
}

export function registerFormItem(item: FormItem): void {
  const { guard, typeId } = item;
  declareFormItem(typeId);
  const open = (player: Player) => {
    if (!player.isValid) return;
    const playerId = asPlayerId(player.id);
    if (!guard.tryOpen(playerId, system.currentTick)) return;
    // Before-events are read-only; reserve the guard now to coalesce events from the same press.
    system.run(() => {
      void guard.run(playerId, async () => {
        if (player.isValid) await item.open(playerId);
      });
    });
  };
  world.beforeEvents.itemUse.subscribe((event) => {
    if (event.itemStack.typeId !== typeId) return;
    event.cancel = true;
    open(event.source);
  });
  world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
    if (event.itemStack?.typeId !== typeId) return;
    event.cancel = true;
    if (event.isFirstEvent) open(event.player);
  });

  if (item.claimsEntityPress) {
    world.beforeEvents.playerInteractWithEntity.subscribe((event) => {
      if (event.itemStack?.typeId !== typeId) return;
      if (!item.claimsEntityPress?.(event.player, event.target)) return;
      event.cancel = true;
      open(event.player);
    });
  }
}
