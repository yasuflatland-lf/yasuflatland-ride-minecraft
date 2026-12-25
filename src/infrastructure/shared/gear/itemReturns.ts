import { type Entity, ItemStack, world } from "@minecraft/server";
import type { ItemReturn } from "../../../domain/shared/giveBack";
import { asDimensionId } from "../../../domain/shared/ids";

export function itemReturnAt(
  source: Pick<Entity, "dimension" | "location">,
  item: string,
): ItemReturn {
  return {
    item,
    dimension: asDimensionId(source.dimension.id),
    at: { ...source.location },
  };
}

export function giveItemReturn({ item, dimension, at }: ItemReturn): void {
  world.getDimension(dimension).spawnItem(new ItemStack(item, 1), at);
}
