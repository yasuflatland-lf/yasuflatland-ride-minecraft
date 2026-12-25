import type { ToolboxDrops } from "../../application/toolbox/ports";
import { playerById } from "../shared/engine/players";

export const toolboxDrops: ToolboxDrops = {
  liesNear(playerId, id, radius) {
    try {
      const player = playerById(playerId);
      if (!player?.isValid) return false;
      return player.dimension
        .getEntities({
          type: "minecraft:item",
          location: player.location,
          maxDistance: radius,
        })
        .some(
          (entity) =>
            entity.getComponent("minecraft:item")?.itemStack.typeId === id,
        );
    } catch {
      return false;
    }
  },
};
