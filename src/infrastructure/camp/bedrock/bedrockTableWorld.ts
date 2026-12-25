import type { TableWorld } from "../../../application/camp/ports/table";
import type { GearOccupancy } from "../../../application/shared/ports/gearOccupancy";
import { TABLE_SPEC } from "../../../domain/camp/spec";
import { asTableId, type TableId } from "../../../domain/camp/table";
import type { Cell } from "../../../domain/shared/cells";
import type { SnappedYaw } from "../../../domain/shared/facing";
import type { DimensionId, PlayerId } from "../../../domain/shared/ids";
import type { Vec3 } from "../../../domain/shared/vec";
import { showActionBar, showHitsLeftHint } from "../../shared/engine/players";
import {
  fixedGiveBack,
  gearAdapter,
  isGearNear,
  spawnIn,
} from "../../shared/gear/gearEntity";
import { BedrockPaidGroundCells } from "../../shared/gear/groundCells";
import type { TopHostRegistry } from "../../shared/gear/tableTop/registry";
import {
  CAMP_TABLE_ITEM,
  CAMP_TABLE_TYPE,
  DUTCH_OVEN_ON_TOP_HINT,
  TABLE_HITS_LEFT_HINT,
} from "../identifiers";

const tables = gearAdapter<TableId>({
  typeIds: CAMP_TABLE_TYPE,
  giveBackOf: fixedGiveBack(CAMP_TABLE_ITEM, TABLE_SPEC.giveBack),
});

export class BedrockTableWorld
  extends BedrockPaidGroundCells
  implements TableWorld
{
  constructor(
    private readonly vehicles: {
      occupancy: GearOccupancy;
      topHosts: TopHostRegistry;
      isVehicleSpace(dimensionId: DimensionId, cell: Cell): boolean;
    },
  ) {
    super(vehicles, CAMP_TABLE_ITEM);
  }

  hasTableNear(dimensionId: DimensionId, at: Vec3): boolean {
    return isGearNear(dimensionId, CAMP_TABLE_TYPE, at, TABLE_SPEC.spacing);
  }

  spawnTable(
    dimensionId: DimensionId,
    at: Vec3,
    yaw: SnappedYaw,
  ): TableId | undefined {
    const entity = spawnIn(dimensionId, CAMP_TABLE_TYPE, at, yaw);
    return entity && asTableId(entity.id);
  }

  itemsOnTable(id: TableId): number {
    return this.vehicles.topHosts.hostedOn("camp_table", id).length;
  }

  showOvenOnTop(player: PlayerId): void {
    showActionBar(player, {
      translate: DUTCH_OVEN_ON_TOP_HINT,
    });
  }

  itemReturnOf = tables.itemReturnOf;
  returnItem = tables.returnItem;
  removeTable = tables.remove;

  showHitsLeft(playerId: PlayerId, hitsLeft: number): void {
    showHitsLeftHint(playerId, TABLE_HITS_LEFT_HINT, hitsLeft);
  }
}
