import { type Entity, ItemStack, world } from "@minecraft/server";
import {
  type GiveBackPolicy,
  type ItemReturn,
  returnReceiver,
} from "../../../domain/shared/giveBack";
import { asDimensionId, type PlayerId } from "../../../domain/shared/ids";
import { giveOrDrop, playerById } from "../engine/players";

export function itemReturnAt(
  source: Pick<Entity, "dimension" | "location">,
  item: string,
  policy: GiveBackPolicy,
  hitter: PlayerId | undefined,
): ItemReturn {
  return {
    item,
    dimension: asDimensionId(source.dimension.id),
    at: { ...source.location },
    receiver: returnReceiver(policy, hitter),
  };
}

export function giveItemReturn({
  item,
  dimension,
  at,
  receiver,
}: ItemReturn): void {
  const player = receiver === undefined ? undefined : playerById(receiver);
  const stack = new ItemStack(item, 1);
  if (player?.isValid) giveOrDrop(player, [stack]);
  else world.getDimension(dimension).spawnItem(stack, at);
}
