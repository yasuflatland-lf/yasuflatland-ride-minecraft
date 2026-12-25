import { ItemStack } from "@minecraft/server";
import type { GearOccupancy } from "../../../application/shared/ports/gearOccupancy";
import type { GroundCellsWorld } from "../../../application/shared/ports/groundCells";
import type { ItemPayment } from "../../../application/shared/ports/itemPayment";
import type { SpaceCheck } from "../../../application/shared/ports/space";
import type { Cell } from "../../../domain/shared/cells";
import type { DimensionId, PlayerId } from "../../../domain/shared/ids";
import { blockIn } from "../engine/blocks";
import {
  consumeHeld,
  giveOrDrop,
  isCreative,
  playerById,
} from "../engine/players";
import { isOwnTypeId } from "../identifiers";

function creativePlayer(player: PlayerId): boolean {
  return isCreative(playerById(player));
}

interface GroundChecks {
  occupancy: GearOccupancy;
  isVehicleSpace: SpaceCheck;
}

/** The block and space reads every ground-placed item shares (ADR 0122, 0129). */
export class BedrockGroundCells implements GroundCellsWorld {
  readonly occupancy: GearOccupancy;

  constructor(private readonly checks: GroundChecks) {
    this.occupancy = checks.occupancy;
  }

  isAir(dimension: DimensionId, at: Cell): boolean {
    return blockIn(dimension, at)?.isAir === true;
  }

  isOwnBlock(dimension: DimensionId, at: Cell): boolean {
    return isOwnTypeId(blockIn(dimension, at)?.typeId);
  }

  isVehicleSpace(dimension: DimensionId, at: Cell): boolean {
    return this.checks.isVehicleSpace(dimension, at);
  }
}

/** Adds payment with one fixed item id (ADR 0024). */
export class BedrockPaidGroundCells
  extends BedrockGroundCells
  implements ItemPayment
{
  isCreative(player: PlayerId): boolean {
    return creativePlayer(player);
  }

  readonly consumeItem;
  readonly refund;

  constructor(checks: GroundChecks, itemId: string) {
    super(checks);
    const payment = paidItem(itemId);
    this.consumeItem = payment.consumeItem;
    this.refund = payment.refund;
  }
}

export function paidItem(
  itemId: string,
  checkCreative = creativePlayer,
): ItemPayment {
  return {
    isCreative: checkCreative,
    consumeItem(player, slot) {
      const entity = playerById(player);
      return entity !== undefined && consumeHeld(entity, itemId, slot);
    },
    refund(player) {
      const entity = playerById(player);
      if (entity) giveOrDrop(entity, [new ItemStack(itemId, 1)]);
    },
  };
}
