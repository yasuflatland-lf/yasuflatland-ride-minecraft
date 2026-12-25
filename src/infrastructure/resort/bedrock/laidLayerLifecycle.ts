import { type Dimension, type Entity, system, world } from "@minecraft/server";
import { type Cell, cellOf } from "../../../domain/shared/cells";
import type { DimensionId } from "../../../domain/shared/ids";
import { safeBlockAt } from "../../shared/engine/blocks";
import { registerLaidBlockGuard } from "../../shared/laid/laidBlockGuard";

export function registerLaidLayerLifecycle<Id extends string>(layer: {
  owns(typeId: string): boolean;
  idOf(entity: Entity): Id;
  remember(entity: Entity): void;
  isLoaded(id: Id): boolean;
  clear(id: Id): boolean;
  ownerAt(dimension: DimensionId, cell: Cell, typeId: string): Id | undefined;
}): { retryCleared(): void } {
  const removed = new Map<Id, { dimension: Dimension; location: Cell }>();
  function retryCleared() {
    for (const [id, { dimension, location }] of removed) {
      if (layer.isLoaded(id)) {
        removed.delete(id);
        continue;
      }
      // entityRemove also fires on unload. Wait until the origin is readable.
      if (safeBlockAt(dimension, location) === undefined) continue;
      if (layer.clear(id)) removed.delete(id);
    }
  }
  world.afterEvents.entityLoad.subscribe(({ entity }) => {
    if (layer.owns(entity.typeId)) layer.remember(entity);
  });
  world.beforeEvents.entityRemove.subscribe(({ removedEntity: entity }) => {
    if (!layer.owns(entity.typeId)) return;
    layer.remember(entity);
    removed.set(layer.idOf(entity), {
      dimension: entity.dimension,
      location: cellOf(entity.location),
    });
    system.run(retryCleared);
  });
  registerLaidBlockGuard((dimension, cell, typeId) =>
    layer.ownerAt(dimension, cell, typeId),
  );
  return { retryCleared };
}
