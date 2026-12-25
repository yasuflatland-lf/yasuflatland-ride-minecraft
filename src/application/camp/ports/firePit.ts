import type { FirePitId } from "../../../domain/camp/firePit";
import type { DimensionId, PlayerId } from "../../../domain/shared/ids";
import type { Vec3 } from "../../../domain/shared/vec";
import type { GearOccupancy } from "../../shared/ports/gearOccupancy";
import type { GroundCellsWorld } from "../../shared/ports/groundCells";
import type { HitsLeftFeedback } from "../../shared/ports/hitsLeft";
import type { ItemPayment } from "../../shared/ports/itemPayment";
import type { ItemReturns } from "../../shared/ports/itemReturns";

export interface FirePitWorld
  extends HitsLeftFeedback,
    GroundCellsWorld,
    ItemPayment,
    ItemReturns<FirePitId> {
  readonly occupancy: GearOccupancy;
  hasFirePitNear(dimension: DimensionId, at: Vec3): boolean;
  spawnFirePit(
    dimension: DimensionId,
    at: Vec3,
    yaw: number,
  ): FirePitId | undefined;
  isCovered(id: FirePitId): boolean;
  showCoveredHint(player: PlayerId): void;
  isLit(id: FirePitId): boolean;
  setLit(id: FirePitId, lit: boolean): void;
  wearFlintAndSteel(player: PlayerId, slot: number): void;
  removeFirePit(id: FirePitId): void;
}
