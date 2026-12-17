import { EquipmentSlot, ItemStack } from "@minecraft/server";
import type { ToolboxInventory } from "../../application/toolbox/openToolbox";
import type { PlayerId } from "../../domain/shared/ids";
import type { CarriedStack } from "../../domain/toolbox/putAway";
import { giveOrDrop, playerById } from "../shared/players";

function stacks(playerId: PlayerId): CarriedStack[] | undefined {
  const player = playerById(playerId);
  if (!player?.isValid) return;
  const carried: CarriedStack[] = [];
  const inventory = player.getComponent("minecraft:inventory")?.container;
  if (inventory) {
    for (let slot = 0; slot < inventory.size; slot++) {
      const item = inventory.getItem(slot);
      if (item) carried.push({ slot, id: item.typeId, amount: item.amount });
    }
  }
  const offhand = player
    .getComponent("minecraft:equippable")
    ?.getEquipment(EquipmentSlot.Offhand);
  if (offhand) {
    carried.push({
      slot: "offhand",
      id: offhand.typeId,
      amount: offhand.amount,
    });
  }
  return carried;
}

export const toolboxInventory: ToolboxInventory = {
  stacks,
  carried(playerId) {
    const carried = stacks(playerId);
    return carried && new Set(carried.map((stack) => stack.id));
  },
  heldSlot(playerId) {
    const player = playerById(playerId);
    if (!player?.isValid) return;
    return player.selectedSlotIndex;
  },
  clear(playerId, slots) {
    const player = playerById(playerId);
    if (!player?.isValid) return;
    const inventory = player.getComponent("minecraft:inventory")?.container;
    for (const slot of slots) {
      if (slot === "offhand") {
        player
          .getComponent("minecraft:equippable")
          ?.setEquipment(EquipmentSlot.Offhand);
      } else {
        inventory?.setItem(slot);
      }
    }
  },
  give(playerId, ids) {
    const player = playerById(playerId);
    if (!player?.isValid) return;
    giveOrDrop(
      player,
      ids.map((id) => new ItemStack(id, 1)),
    );
  },
};
