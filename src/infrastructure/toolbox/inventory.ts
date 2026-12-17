import { EquipmentSlot, ItemStack } from "@minecraft/server";
import type { ToolboxInventory } from "../../application/toolbox/openToolbox";
import { giveOrDrop, playerById } from "../shared/players";

export const toolboxInventory: ToolboxInventory = {
  carried(playerId) {
    const player = playerById(playerId);
    if (!player?.isValid) return;
    const carried = new Set<string>();
    const inventory = player.getComponent("minecraft:inventory")?.container;
    if (inventory) {
      for (let slot = 0; slot < inventory.size; slot++) {
        const item = inventory.getItem(slot);
        if (item) carried.add(item.typeId);
      }
    }
    const offhand = player
      .getComponent("minecraft:equippable")
      ?.getEquipment(EquipmentSlot.Offhand);
    if (offhand) carried.add(offhand.typeId);
    return carried;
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
