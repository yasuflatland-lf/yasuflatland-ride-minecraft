import type { ParasolId } from "../../../domain/resort/ids";
import type { ParasolPose } from "../../../domain/resort/parasolPose";
import type { Cell } from "../../../domain/shared/cells";
import type { DimensionId, PlayerId } from "../../../domain/shared/ids";
import type { Vec3 } from "../../../domain/shared/vec";
import type { GearOccupancy } from "../../shared/ports/gearOccupancy";
import type { GroundCellsWorld } from "../../shared/ports/groundCells";
import type { HitsLeftFeedback } from "../../shared/ports/hitsLeft";
import type { ItemPayment } from "../../shared/ports/itemPayment";
import type { ItemReturns } from "../../shared/ports/itemReturns";

export interface ParasolWorld extends GroundCellsWorld, ItemPayment {
  readonly occupancy: GearOccupancy;
  isSolidTop(dimension: DimensionId, cell: Cell): boolean;
  isCampSpace(dimension: DimensionId, cell: Cell): boolean;
  baseCellsNear(dimension: DimensionId, at: Vec3, radius: number): Vec3[];
  spawn(dimension: DimensionId, pose: ParasolPose): ParasolId | undefined;
  showBlocked(player: PlayerId): void;
  layCeiling(id: ParasolId): void;
}
export interface ParasolTakeBackWorld
  extends HitsLeftFeedback,
    ItemReturns<ParasolId> {
  remove(id: ParasolId): void;
  clearCeiling(id: ParasolId): void;
  showTaken(player: PlayerId): void;
}
