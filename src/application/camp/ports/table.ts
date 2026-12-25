import type { TableId } from "../../../domain/camp/table";
import type { SnappedYaw } from "../../../domain/shared/facing";
import type { DimensionId, PlayerId } from "../../../domain/shared/ids";
import type { Vec3 } from "../../../domain/shared/vec";
import type { GearOccupancy } from "../../shared/ports/gearOccupancy";
import type { GroundCellsWorld } from "../../shared/ports/groundCells";
import type { HitsLeftFeedback } from "../../shared/ports/hitsLeft";
import type { ItemPayment } from "../../shared/ports/itemPayment";
import type { ItemReturns } from "../../shared/ports/itemReturns";

export interface TableWorld
  extends HitsLeftFeedback,
    GroundCellsWorld,
    ItemPayment,
    ItemReturns<TableId> {
  readonly occupancy: GearOccupancy;
  /** How many items of any kind stand on the table. */
  itemsOnTable(id: TableId): number;
  showOvenOnTop(player: PlayerId): void;
  hasTableNear(dimensionId: DimensionId, at: Vec3): boolean;
  spawnTable(
    dimensionId: DimensionId,
    at: Vec3,
    yaw: SnappedYaw,
  ): TableId | undefined;
  removeTable(tableId: TableId): void;
}
