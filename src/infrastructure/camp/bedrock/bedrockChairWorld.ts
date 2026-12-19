// Implements ChairWorld with @minecraft/server (ADR 0012, 0122).

import type { ChairWorld } from "../../../application/camp/ports/chair";
import {
  asChairId,
  type ChairId,
  type ChairKindId,
} from "../../../domain/camp/chair";
import { CHAIR_SPEC } from "../../../domain/camp/spec";
import { type Cell, cellCenter } from "../../../domain/shared/cells";
import type { DimensionId, PlayerId } from "../../../domain/shared/ids";
import type { Vec3 } from "../../../domain/shared/vec";
import { hasEntityNear } from "../../shared/entities";
import { gearAdapter, spawnIn } from "../../shared/gearEntity";
import { BedrockGroundCells, paidItem } from "../../shared/groundCells";
import { showHitsLeftHint } from "../../shared/players";
import { playerRiderOf } from "../../shared/seating";
import { CHAIR_KIND_BY_TYPE, CHAIR_KINDS } from "../identifiers";

const chairs = gearAdapter<ChairId>({
  typeIds: CHAIR_KIND_BY_TYPE,
  giveBackOf(entity) {
    const kind = CHAIR_KIND_BY_TYPE.get(entity.typeId);
    return kind === undefined
      ? undefined
      : { item: CHAIR_KINDS[kind].itemId, policy: CHAIR_SPEC.giveBack };
  },
});

export class BedrockChairWorld
  extends BedrockGroundCells
  implements ChairWorld
{
  constructor(vehicles: {
    isVehicleSpace(dimensionId: DimensionId, cell: Cell): boolean;
  }) {
    super((dimension, cell) => vehicles.isVehicleSpace(dimension, cell));
  }

  kindOf(chairId: ChairId): ChairKindId | undefined {
    const chair = chairs.entity(chairId);
    return chair === undefined
      ? undefined
      : CHAIR_KIND_BY_TYPE.get(chair.typeId);
  }

  hasChairAt(kind: ChairKindId, dimensionId: DimensionId, cell: Cell): boolean {
    return (
      hasEntityNear(
        dimensionId,
        CHAIR_KINDS[kind].typeId,
        cellCenter(cell, -0.5),
        CHAIR_SPEC.sameCellDistance,
      ) ?? false
    );
  }

  paymentFor(kind: ChairKindId) {
    return paidItem(CHAIR_KINDS[kind].itemId);
  }

  spawnChair(
    kind: ChairKindId,
    dimensionId: DimensionId,
    at: Vec3,
    yaw: number,
  ): ChairId | undefined {
    const entity = spawnIn(dimensionId, CHAIR_KINDS[kind].typeId, at, yaw);
    return entity && asChairId(entity.id);
  }

  isOccupied(chairId: ChairId): boolean {
    return playerRiderOf(chairs.entity(chairId)) !== undefined;
  }

  removeChair = chairs.remove;
  itemReturnOf = chairs.itemReturnOf;
  returnItem = chairs.returnItem;

  showHitsLeft(kind: ChairKindId, playerId: PlayerId, hitsLeft: number): void {
    showHitsLeftHint(playerId, CHAIR_KINDS[kind].hitsHint, hitsLeft);
  }
}
