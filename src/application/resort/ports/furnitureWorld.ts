import type {
  FurnitureKind,
  FurniturePose,
} from "../../../domain/resort/furniture";
import type { FurnitureId } from "../../../domain/resort/ids";
import type { Cell } from "../../../domain/shared/cells";
import type { DimensionId, PlayerId } from "../../../domain/shared/ids";
import type { Vec3 } from "../../../domain/shared/vec";
import type { GearOccupancy } from "../../shared/ports/gearOccupancy";
import type { GroundCellsWorld } from "../../shared/ports/groundCells";
import type { HitsLeftFeedback } from "../../shared/ports/hitsLeft";
import type { ItemPayment } from "../../shared/ports/itemPayment";
import type { ItemReturns } from "../../shared/ports/itemReturns";

import type { FurnitureTopBlocksWorld } from "./furnitureTopBlocks";

export interface FurnitureWorld
  extends GroundCellsWorld,
    Pick<FurnitureTopBlocksWorld, "layTop"> {
  readonly occupancy: GearOccupancy;
  isCampSpace(dimension: DimensionId, cell: Cell): boolean;
  isSolidTop(dimension: DimensionId, cell: Cell): boolean;
  resortGearCells(dimension: DimensionId, near: Vec3, radius: number): Cell[];
  spawn(dimension: DimensionId, pose: FurniturePose): FurnitureId | undefined;
  paymentFor(kind: FurnitureKind): ItemPayment;
  showBlocked(player: PlayerId): void;
}
export interface FurnitureTakeBackWorld
  extends HitsLeftFeedback,
    Pick<FurnitureTopBlocksWorld, "clearTop" | "blockAboveTop">,
    ItemReturns<FurnitureId, PlayerId> {
  kindOf(id: FurnitureId): FurnitureKind | undefined;
  isOccupied(id: FurnitureId): boolean;
  somethingOnTop(id: FurnitureId): boolean;
  remove(id: FurnitureId): void;
  showRefused(player: PlayerId, reason: "occupied" | "somethingOnTop"): void;
  showTaken(player: PlayerId): void;
}
