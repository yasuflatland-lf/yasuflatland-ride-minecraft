import { type Entity, world } from "@minecraft/server";
import type { HitsLeftFeedback } from "../../../application/shared/ports/hitsLeft";
import type { ItemReturns } from "../../../application/shared/ports/itemReturns";
import type { SpaceCheck } from "../../../application/shared/ports/space";
import type { GiveBackPolicy } from "../../../domain/shared/giveBack";
import type { DimensionId, PlayerId } from "../../../domain/shared/ids";
import type { Vec3 } from "../../../domain/shared/vec";
import { isSolidTop } from "../engine/blocks";
import {
  entityOfType,
  hasEntityNear,
  spawnWithRollback,
} from "../engine/entities";
import { showActionBar, showHitsLeftHint } from "../engine/players";
import { NAMESPACE } from "../identifiers";
import { giveItemReturn, itemReturnAt } from "./itemReturns";

export function gearEntities<Id extends string>(
  typeIds: Parameters<typeof entityOfType>[2],
) {
  function entity(id: Id): Entity | undefined {
    try {
      return entityOfType(world, id, typeIds);
    } catch {
      return undefined;
    }
  }

  return {
    entity,
    remove(id: Id): void {
      entity(id)?.remove();
    },
  };
}

interface GearGiveBack {
  readonly item: string;
  readonly policy: GiveBackPolicy;
}

interface GearAdapter<Id extends string> extends ItemReturns<Id> {
  entity(id: Id): Entity | undefined;
  remove(id: Id): void;
}

export function fixedGiveBack(
  item: string,
  policy: GiveBackPolicy,
): () => GearGiveBack {
  return () => ({ item, policy });
}

export function gearAdapter<Id extends string>(spec: {
  typeIds: Parameters<typeof entityOfType>[2];
  giveBackOf(entity: Entity): GearGiveBack | undefined;
}): GearAdapter<Id> {
  const entities = gearEntities<Id>(spec.typeIds);
  return {
    ...entities,
    itemReturnOf(id, hitter) {
      const entity = entities.entity(id);
      if (!entity) return undefined;
      const result = spec.giveBackOf(entity);
      return result
        ? itemReturnAt(entity, result.item, result.policy, hitter)
        : undefined;
    },
    returnItem: giveItemReturn,
  };
}

export function isGearNear(
  dimension: DimensionId,
  typeId: string,
  at: Vec3,
  distance: number,
): boolean {
  return hasEntityNear(dimension, typeId, at, distance) ?? true;
}

export function spawnIn(
  dimensionId: DimensionId,
  typeId: string,
  at: Vec3,
  yaw: number,
  setup?: (entity: Entity) => void,
): Entity | undefined {
  let dimension: ReturnType<typeof world.getDimension>;
  try {
    dimension = world.getDimension(dimensionId);
  } catch {
    return undefined;
  }
  return spawnWithRollback(dimension, typeId, at, yaw, setup);
}

interface GearFeedback extends HitsLeftFeedback {
  showBlocked(player: PlayerId): void;
  showTaken(player: PlayerId): void;
  showRefused(player: PlayerId, reason: string, args?: string[]): void;
}

export function gearFeedback(prefix: string): GearFeedback {
  const keyPrefix = `${NAMESPACE}.${prefix}`;

  function show(player: PlayerId, message: string, args?: string[]): void {
    const translate = `${keyPrefix}.${message}`;
    showActionBar(
      player,
      args === undefined ? { translate } : { translate, with: args },
    );
  }

  return {
    showBlocked: (player) => show(player, "blocked", []),
    showHitsLeft: (player, left) =>
      showHitsLeftHint(player, `${keyPrefix}.hits_left`, left),
    showTaken: (player) => show(player, "taken", []),
    showRefused: show,
  };
}

export function gearGroundChecks(deps: { isCampSpace: SpaceCheck }): {
  isSolidTop: SpaceCheck;
  isCampSpace: SpaceCheck;
} {
  return {
    isSolidTop: (dimension, cell) => isSolidTop(dimension, cell),
    isCampSpace: (dimension, cell) => deps.isCampSpace(dimension, cell),
  };
}
