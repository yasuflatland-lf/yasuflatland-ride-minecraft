// Port for placing, sitting on, and taking back chairs; implemented in the infrastructure layer (ADR 0012, 0122).
import type { ChairId, ChairKindId } from "../../../domain/camp/chair";
import type { Cell } from "../../../domain/shared/cells";
import type { SnappedYaw } from "../../../domain/shared/facing";
import type { DimensionId, PlayerId } from "../../../domain/shared/ids";
import type { Vec3 } from "../../../domain/shared/vec";
import type { GearOccupancy } from "../../shared/ports/gearOccupancy";
import type { ItemPayment } from "../../shared/ports/itemPayment";
import type { ItemReturns } from "../../shared/ports/itemReturns";

export interface ChairWorld extends ItemReturns<ChairId> {
  readonly occupancy: GearOccupancy;
  isAir(dimensionId: DimensionId, at: Cell): boolean;
  /** Whether a vehicle stands on `cell` or laid its room blocks there or in the block under it. */
  isVehicleSpace(dimensionId: DimensionId, cell: Cell): boolean;
  /** Whether the block at `at` is one of this add-on's blocks, such as a camper's room block. */
  isOwnBlock(dimensionId: DimensionId, at: Cell): boolean;
  /** Whether a chair already stands in `cell`. */
  hasChairAt(kind: ChairKindId, dimensionId: DimensionId, cell: Cell): boolean;
  paymentFor(kind: ChairKindId): ItemPayment;
  spawnChair(
    kind: ChairKindId,
    dimensionId: DimensionId,
    at: Vec3,
    yaw: SnappedYaw,
  ): ChairId | undefined;
  /** Whether someone sits on the chair. */
  isOccupied(chairId: ChairId): boolean;
  removeChair(chairId: ChairId): void;
  /** Tells the player how many more hits take the chair back. */
  showHitsLeft(kind: ChairKindId, playerId: PlayerId, hitsLeft: number): void;
}
