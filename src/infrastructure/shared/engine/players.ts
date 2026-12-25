import {
  GameMode,
  type ItemStack,
  type Player,
  world,
} from "@minecraft/server";
import type { PlayerId } from "../../../domain/shared/ids";

const PLAYER_TYPE = "minecraft:player";

/** Takes one item from `slot`, but only if it still holds `typeId` (ADR 0024). */
export function consumeHeld(
  player: Player,
  typeId: string,
  slot: number,
): boolean {
  const inv = player.getComponent("minecraft:inventory")?.container;
  if (!inv) return false;
  const item = inv.getItem(slot);
  if (!item || item.typeId !== typeId) return false;
  if (item.amount > 1) {
    item.amount -= 1;
    inv.setItem(slot, item);
  } else {
    inv.setItem(slot, undefined);
  }
  return true;
}

/** Adds each item to the inventory and drops what does not fit at the player's feet. */
export function giveOrDrop(player: Player, items: readonly ItemStack[]): void {
  const inv = player.getComponent("minecraft:inventory")?.container;
  for (const item of items) {
    const leftover = inv ? inv.addItem(item) : item;
    if (leftover) player.dimension.spawnItem(leftover, player.location);
  }
}

/** Whether the player is in Creative; false for a missing player. */
export function isCreative(player: Player | undefined): boolean {
  // getGameMode throws on a handle whose player has left (isValid false).
  return player?.isValid === true && player.getGameMode() === GameMode.Creative;
}

/** The player with `playerId`, or undefined when the id is malformed, the entity is gone, or it is not a player. */
export function playerById(playerId: PlayerId): Player | undefined {
  let entity: ReturnType<typeof world.getEntity>;
  try {
    entity = world.getEntity(playerId);
  } catch {
    // The engine throws when the entity id is malformed.
    return undefined;
  }
  return entity?.typeId === PLAYER_TYPE ? (entity as Player) : undefined;
}

export type ActionBarMessage = Parameters<
  Player["onScreenDisplay"]["setActionBar"]
>[0];

/** A player can leave between the interaction and its feedback. */
export function showActionBar(
  playerId: PlayerId,
  message: ActionBarMessage,
): void {
  const player = playerById(playerId);
  if (player?.isValid) player.onScreenDisplay.setActionBar(message);
}

export function showHitsLeftHint(
  playerId: PlayerId,
  translate: string,
  hitsLeft: number,
): void {
  showActionBar(playerId, { translate, with: [String(hitsLeft)] });
}
