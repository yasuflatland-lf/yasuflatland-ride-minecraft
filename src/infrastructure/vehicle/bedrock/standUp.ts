import type { Dimension, Entity, Player } from "@minecraft/server";
import { cellOf } from "../../../domain/shared/cells";
import { isStandable } from "../../../domain/shared/standing";
import type { Vec3 } from "../../../domain/shared/vec";
import { distance3 } from "../../../domain/shared/vec";
import { deckStandPolicy } from "../../../domain/vehicle/seatExit";
import { sampleBlock } from "../../shared/engine/blocks";

// The engine drops a dismounting rider next to the box of the entity the rider
// left, outside the camper wall or on its roof at worst, so within a few blocks of
// it. A player who left by /tp, an ender pearl or a portal lands farther and is not
// pulled back (ADR 0109).
const STAND_UP_REACH = 6;

// The feet and head cells at the point must be open, so a block placed there (such
// as one a player put in a camper aisle) leaves the rider at the engine's dismount
// spot instead of trapping them in it (ADR 0109). An open fridge door's plate has no
// collision, so it leaves the cell open (ADR 0123).
export const openCellSpot = (
  dimension: Dimension,
  at: Vec3,
  isStandableRoomBlock: (typeId: string) => boolean,
): Vec3 | undefined => {
  const cell = cellOf(at);
  const options = { probeSolidity: false };
  const feet = sampleBlock(dimension, cell, options);
  const head = sampleBlock(dimension, { ...cell, y: cell.y + 1 }, options);
  return isStandable(
    feet,
    head,
    undefined,
    deckStandPolicy(isStandableRoomBlock),
  )
    ? at
    : undefined;
};

/**
 * Moves `player` to the spot `place` finds for `at`, keeping their view (ADR 0109).
 * It leaves the player where the engine put them if they ride something again (they
 * boarded the vehicle or another seat), are no longer valid or are dead, are in
 * another dimension than `from` or more than STAND_UP_REACH blocks from it, or if
 * `place` finds no spot. Returns whether the player was moved.
 */
export function standUp(
  player: Player,
  from: Entity,
  at: Vec3,
  place: (dimension: Dimension, at: Vec3) => Vec3 | undefined,
): boolean {
  if (
    !player.isValid ||
    player.dimension.id !== from.dimension.id ||
    player.getComponent("minecraft:riding") ||
    (player.getComponent("minecraft:health")?.currentValue ?? 1) <= 0 ||
    distance3(player.location, from.location) > STAND_UP_REACH
  )
    return false;
  const spot = place(from.dimension, at);
  if (!spot) return false;
  player.teleport(spot, { rotation: player.getRotation() });
  return true;
}
