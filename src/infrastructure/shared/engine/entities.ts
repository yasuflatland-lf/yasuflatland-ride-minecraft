import {
  type Dimension,
  type Entity,
  type World,
  world,
} from "@minecraft/server";
import type { DimensionId } from "../../../domain/shared/ids";
import type { Vec3 } from "../../../domain/shared/vec";
import { allDimensions } from "./dimensions";

export function loadedEntityIds(type: string): string[] {
  return allDimensions().flatMap((dimension) =>
    dimension.getEntities({ type }).map((entity) => entity.id),
  );
}

export function removeIfLoaded(entity: Entity): void {
  try {
    if (entity.isValid) entity.remove();
  } catch {
    // The entity can unload between discovery and removal.
  }
}

export function removeUnowned(
  typeId: string,
  isOwned: (entityId: string) => boolean,
): void {
  for (const dimension of allDimensions()) {
    for (const entity of dimension.getEntities({ type: typeId })) {
      if (!isOwned(entity.id)) removeIfLoaded(entity);
    }
  }
}

/** An unavailable dimension or chunk leaves proximity unknown. */
export function hasEntityNear(
  dimensionId: DimensionId,
  typeId: string,
  at: Vec3,
  distance: number,
): boolean | undefined {
  try {
    return (
      world.getDimension(dimensionId).getEntities({
        type: typeId,
        location: at,
        maxDistance: distance,
      }).length > 0
    );
  } catch {
    return undefined;
  }
}

/** The entity while it is loaded and its type is one of `typeIds`. */
export function entityOfType(
  world: Pick<World, "getEntity">,
  id: string,
  typeIds: string | { has(typeId: string): boolean },
): Entity | undefined {
  const entity = world.getEntity(id);
  if (!entity?.isValid) return undefined;
  const matches =
    typeof typeIds === "string"
      ? entity.typeId === typeIds
      : typeIds.has(entity.typeId);
  return matches ? entity : undefined;
}

/**
 * Spawns `typeId` at `at` turned to `yaw`, then runs `setup`. When the spawn or the setup
 * throws (an unloaded chunk can refuse either), removes the entity again and returns undefined.
 */
export function spawnWithRollback(
  dimension: Dimension,
  typeId: string,
  at: Vec3,
  yaw: number,
  setup?: (entity: Entity) => void,
): Entity | undefined {
  let entity: Entity | undefined;
  try {
    entity = dimension.spawnEntity(typeId, at);
    entity.setRotation({ x: 0, y: yaw });
    setup?.(entity);
    return entity;
  } catch {
    try {
      entity?.remove();
    } catch {
      // A chunk can unload between a failed spawn setter and its rollback.
    }
    return undefined;
  }
}
