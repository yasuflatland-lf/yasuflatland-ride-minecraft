import { type Entity, ItemStack, world } from "@minecraft/server";
import type { RoofTentWorld } from "../../../application/camp/ports/roofTent";
import type { GearOccupancy } from "../../../application/shared/ports/gearOccupancy";
import type { SpaceCheck } from "../../../application/shared/ports/space";
import { asRoofTentId, type RoofTentId } from "../../../domain/camp/ids";
import type {
  RoofTentPlan,
  RoofTentRefusal,
} from "../../../domain/camp/roofTent/placement";
import { ROOF_TENT_SPEC } from "../../../domain/camp/spec";
import type { Cell } from "../../../domain/shared/cells";
import { decodeHost, encodeHost } from "../../../domain/shared/hosted";
import {
  asPlayerId,
  type DimensionId,
  type PlayerId,
} from "../../../domain/shared/ids";
import type { Paint } from "../../../domain/shared/paint";
import type { RoofTentShell } from "../../../domain/shared/roofTent";
import type { Vec3 } from "../../../domain/shared/vec";
import { paintEvent } from "../../shared/dyes";
import { blockIn } from "../../shared/engine/blocks";
import { loadedEntityIds } from "../../shared/engine/entities";
import {
  giveOrDrop,
  playerById,
  showActionBar,
  showHitsLeftHint,
} from "../../shared/engine/players";
import {
  fixedGiveBack,
  gearAdapter,
  isGearNear,
} from "../../shared/gear/gearEntity";
import { paidItem } from "../../shared/gear/groundCells";
import {
  PITCH_REFUSAL_MESSAGE,
  ROOF_TENT_HOST_PROPERTY,
  ROOF_TENT_ITEM,
  ROOF_TENT_LADDER_PROPERTY,
  ROOF_TENT_OWNER_PROPERTY,
  ROOF_TENT_SHELL_PROPERTY,
  ROOF_TENT_SUV_BOUNDS_EVENT,
  ROOF_TENT_TYPE,
  TENT_HITS_LEFT_HINT,
} from "../identifiers";

const ROOF_TENT_REFUSAL_MESSAGE: Readonly<Record<RoofTentRefusal, string>> = {
  blocked: PITCH_REFUSAL_MESSAGE.blocked,
  roof_taken: PITCH_REFUSAL_MESSAGE.blocked,
  host_in_use: PITCH_REFUSAL_MESSAGE.blocked,
  unsupported_vehicle: PITCH_REFUSAL_MESSAGE.vehicle,
};

const roofTents = gearAdapter<RoofTentId>({
  typeIds: ROOF_TENT_TYPE,
  giveBackOf: fixedGiveBack(ROOF_TENT_ITEM, ROOF_TENT_SPEC.giveBack),
});
export const roofTentEntity = roofTents.entity;

export function roofTentShell(entity: Entity): RoofTentShell {
  const stored = entity.getDynamicProperty(ROOF_TENT_SHELL_PROPERTY);
  if (stored === "raised" || stored === "flat") return stored;
  // Older saves recorded the shell only through the synced ladder flag.
  const shell =
    entity.getProperty(ROOF_TENT_LADDER_PROPERTY) === true ? "raised" : "flat";
  entity.setDynamicProperty(ROOF_TENT_SHELL_PROPERTY, shell);
  return shell;
}

export class BedrockRoofTentWorld implements RoofTentWorld {
  private readonly removing = new Set<RoofTentId>();

  constructor(
    private readonly deps: {
      occupancy: GearOccupancy;
      isVehicleSpace: SpaceCheck;
      isCampSpace: SpaceCheck;
      beforeRemove(tentId: RoofTentId): void;
      spawned(entity: Entity, yaw: number): void;
    },
  ) {}

  get occupancy() {
    return this.deps.occupancy;
  }

  spawn(
    plan: RoofTentPlan,
    at: { dimensionId: DimensionId; location: Vec3; yaw: number },
    ownerId: PlayerId | undefined,
    paint: Paint,
  ): RoofTentId | undefined {
    let entity: Entity | undefined;
    try {
      entity = world
        .getDimension(at.dimensionId)
        .spawnEntity(ROOF_TENT_TYPE, at.location);
      entity.setRotation({ x: 0, y: at.yaw });
      entity.setProperty(ROOF_TENT_LADDER_PROPERTY, plan.ladder);
      entity.setDynamicProperty(ROOF_TENT_SHELL_PROPERTY, plan.shell);
      if (plan.shell === "raised")
        entity.triggerEvent(ROOF_TENT_SUV_BOUNDS_EVENT);
      entity.setDynamicProperty(ROOF_TENT_OWNER_PROPERTY, ownerId);
      entity.setDynamicProperty(ROOF_TENT_HOST_PROPERTY, encodeHost(plan.host));
      entity.triggerEvent(paintEvent(paint));
      this.deps.spawned(entity, at.yaw);
      return asRoofTentId(entity.id);
    } catch {
      try {
        if (entity?.isValid) entity.remove();
      } catch {
        // The chunk can unload between the failed spawn setup and its cleanup.
      }
      return undefined;
    }
  }

  remove(id: RoofTentId): void {
    this.deps.beforeRemove(id);
    // The entity's before-remove event fires during removal. Cleanup has run.
    this.removing.add(id);
    try {
      roofTentEntity(id)?.remove();
    } finally {
      this.removing.delete(id);
    }
  }

  isRemoving(id: RoofTentId): boolean {
    return this.removing.has(id);
  }
  ownerOf(id: RoofTentId): PlayerId | undefined {
    const value = roofTentEntity(id)?.getDynamicProperty(
      ROOF_TENT_OWNER_PROPERTY,
    );
    return typeof value === "string" ? asPlayerId(value) : undefined;
  }
  hostOf(id: RoofTentId) {
    const value = roofTentEntity(id)?.getDynamicProperty(
      ROOF_TENT_HOST_PROPERTY,
    );
    return decodeHost(typeof value === "string" ? value : "");
  }
  itemReturnOf = roofTents.itemReturnOf;
  returnItem = roofTents.returnItem;
  blockAt = blockIn;
  isVehicleSpace(dimension: DimensionId, cell: Cell): boolean {
    return this.deps.isVehicleSpace(dimension, cell);
  }
  isCampSpace(dimension: DimensionId, cell: Cell): boolean {
    return this.deps.isCampSpace(dimension, cell);
  }
  hasRoofTentNear(dimension: DimensionId, at: Vec3): boolean {
    return isGearNear(
      dimension,
      ROOF_TENT_TYPE,
      at,
      ROOF_TENT_SPEC.groundSpacing,
    );
  }
  loaded(): readonly RoofTentId[] {
    return loadedEntityIds(ROOF_TENT_TYPE).map(asRoofTentId);
  }
  private readonly payment = paidItem(ROOF_TENT_ITEM);
  readonly isCreative = this.payment.isCreative;
  readonly consumeItem = this.payment.consumeItem;
  refund(id: PlayerId, _slot: number): void {
    const player = playerById(id);
    if (player?.isValid) giveOrDrop(player, [new ItemStack(ROOF_TENT_ITEM, 1)]);
  }

  showHitsLeft(id: PlayerId, hitsLeft: number): void {
    showHitsLeftHint(id, TENT_HITS_LEFT_HINT, hitsLeft);
  }
  showRefusal(id: PlayerId, reason: RoofTentRefusal): void {
    showActionBar(id, { translate: ROOF_TENT_REFUSAL_MESSAGE[reason] });
  }
}
