import { type Entity, world } from "@minecraft/server";
import type {
  ParasolTakeBackWorld,
  ParasolWorld,
} from "../../../application/resort/ports/parasolWorld";
import type { GearOccupancy } from "../../../application/shared/ports/gearOccupancy";
import type { SpaceCheck } from "../../../application/shared/ports/space";
import { asParasolId, type ParasolId } from "../../../domain/resort/ids";
import {
  type ParasolPose,
  parasolBaseCenter,
  parasolCeilingCells,
  parasolPoseAt,
} from "../../../domain/resort/parasolPose";
import { PARASOL_SPEC } from "../../../domain/resort/spec";
import type { Cell } from "../../../domain/shared/cells";
import type { DimensionId } from "../../../domain/shared/ids";
import type { Vec3 } from "../../../domain/shared/vec";
import {
  fixedGiveBack,
  gearAdapter,
  gearFeedback,
  gearGroundChecks,
  spawnIn,
} from "../../shared/gear/gearEntity";
import { BedrockPaidGroundCells } from "../../shared/gear/groundCells";
import { OPEN_RAIN_BLOCK } from "../../shared/identifiers";
import { SingleBlockLayer } from "../../shared/laid/laidBlockLayer";
import {
  BEACH_PARASOL,
  BEACH_PARASOL_ITEM,
  PARASOL_CEILING_PROPERTY,
} from "../identifiers";

const adapter = gearAdapter<ParasolId>({
  typeIds: BEACH_PARASOL,
  giveBackOf: fixedGiveBack(BEACH_PARASOL_ITEM, PARASOL_SPEC.giveBack),
});
const feedback = gearFeedback("parasol");

export class BedrockParasolWorld
  extends BedrockPaidGroundCells
  implements ParasolWorld, ParasolTakeBackWorld
{
  entity = adapter.entity;
  remove = adapter.remove;
  itemReturnOf = adapter.itemReturnOf;
  returnItem = adapter.returnItem;
  showBlocked = feedback.showBlocked;
  showHitsLeft = feedback.showHitsLeft;
  showTaken = feedback.showTaken;
  readonly isSolidTop: SpaceCheck;
  readonly isCampSpace: SpaceCheck;

  private readonly layer: SingleBlockLayer<ParasolId>;
  constructor(deps: {
    occupancy: GearOccupancy;
    isVehicleSpace: SpaceCheck;
    isCampSpace: SpaceCheck;
  }) {
    super(deps, BEACH_PARASOL_ITEM);
    ({ isSolidTop: this.isSolidTop, isCampSpace: this.isCampSpace } =
      gearGroundChecks(deps));

    this.layer = new SingleBlockLayer(
      OPEN_RAIN_BLOCK,
      PARASOL_CEILING_PROPERTY,
      deps.isVehicleSpace,
      "parasol ceiling",
    );
  }
  baseCellsNear(dimension: DimensionId, at: Vec3, radius: number): Vec3[] {
    // An axis-aligned query includes every base in the Chebyshev spacing cube.
    return world
      .getDimension(dimension)
      .getEntities({
        type: BEACH_PARASOL,
        location: { x: at.x - radius, y: at.y - radius, z: at.z - radius },
        volume: { x: radius * 2 + 1, y: radius * 2 + 1, z: radius * 2 + 1 },
      })
      .map((entity) => ({
        x: entity.location.x - 0.5,
        y: Math.floor(entity.location.y),
        z: entity.location.z - 0.5,
      }));
  }
  spawn(dimension: DimensionId, pose: ParasolPose): ParasolId | undefined {
    const entity = spawnIn(
      dimension,
      BEACH_PARASOL,
      parasolBaseCenter(pose),
      pose.yaw,
    );
    return entity && asParasolId(entity.id);
  }
  remember(entity: Entity): void {
    this.layer.remember(asParasolId(entity.id), entity);
  }
  layCeiling(id: ParasolId): void {
    const entity = this.entity(id);
    if (!entity) return;
    const pose = parasolEntityPose(entity);
    this.layer.lay(id, entity, parasolCeilingCells(pose));
  }
  clearCeiling(id: ParasolId): boolean {
    return this.layer.clear(id, this.entity(id)).length === 0;
  }
  ceilingOwner(
    dimension: DimensionId,
    cell: Cell,
    typeId: string,
  ): string | undefined {
    return this.layer.ownerOf(dimension, cell, typeId);
  }
}

export function parasolEntityPose(entity: Entity): ParasolPose {
  return parasolPoseAt(
    {
      x: entity.location.x - 0.5,
      y: Math.floor(entity.location.y),
      z: entity.location.z - 0.5,
    },
    entity.getRotation().y,
  );
}
