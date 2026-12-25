// Implements ChairWorld with @minecraft/server (ADR 0012, 0122).

import type { ChairWorld } from "../../../application/camp/ports/chair";
import type { GearOccupancy } from "../../../application/shared/ports/gearOccupancy";
import {
  asChairId,
  type ChairId,
  type ChairKindId,
} from "../../../domain/camp/chair";
import { CHAIR_SPEC } from "../../../domain/camp/spec";
import { type Cell, cellCenter } from "../../../domain/shared/cells";
import type { SnappedYaw } from "../../../domain/shared/facing";
import type { DimensionId, PlayerId } from "../../../domain/shared/ids";
import type { Vec3 } from "../../../domain/shared/vec";
import { hasEntityNear } from "../../shared/engine/entities";
import { showHitsLeftHint } from "../../shared/engine/players";
import { gearAdapter, spawnIn } from "../../shared/gear/gearEntity";
import { BedrockGroundCells, paidItem } from "../../shared/gear/groundCells";
import { playerRiderOf } from "../../shared/gear/seating";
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
    occupancy: GearOccupancy;
    isVehicleSpace(dimensionId: DimensionId, cell: Cell): boolean;
  }) {
    super(vehicles);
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
    yaw: SnappedYaw,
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
