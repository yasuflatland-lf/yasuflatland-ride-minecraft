import type { RoofTentId } from "../../../domain/camp/ids";
import type {
  RoofTentBlock,
  RoofTentPlan,
  RoofTentRefusal,
} from "../../../domain/camp/roofTent/placement";
import type { Cell } from "../../../domain/shared/cells";
import type { Host } from "../../../domain/shared/hosted";
import type { DimensionId, PlayerId } from "../../../domain/shared/ids";
import type { Paint } from "../../../domain/shared/paint";
import type { Vec3 } from "../../../domain/shared/vec";
import type { GearOccupancy } from "../../shared/ports/gearOccupancy";
import type { HitsLeftFeedback } from "../../shared/ports/hitsLeft";
import type { ItemPayment } from "../../shared/ports/itemPayment";
import type { ItemReturns } from "../../shared/ports/itemReturns";

export interface RoofTentWorld
  extends ItemPayment,
    HitsLeftFeedback,
    ItemReturns<RoofTentId> {
  readonly occupancy: GearOccupancy;
  spawn(
    plan: RoofTentPlan,
    at: { dimensionId: DimensionId; location: Vec3; yaw: number },
    ownerId: PlayerId | undefined,
    paint: Paint,
  ): RoofTentId | undefined;
  remove(tentId: RoofTentId): void;
  ownerOf(tentId: RoofTentId): PlayerId | undefined;
  hostOf(tentId: RoofTentId): Host;
  blockAt(dimensionId: DimensionId, cell: Cell): RoofTentBlock | undefined;
  isVehicleSpace(dimensionId: DimensionId, cell: Cell): boolean;
  isCampSpace(dimensionId: DimensionId, cell: Cell): boolean;
  hasRoofTentNear(dimensionId: DimensionId, at: Vec3): boolean;
  loaded(): readonly RoofTentId[];
  showRefusal(playerId: PlayerId, reason: RoofTentRefusal): void;
}

export interface OccupantEjector {
  eject(tentId: RoofTentId): void;
}

export interface RoofTentRemoved {
  removed(tentId: RoofTentId): void;
}
