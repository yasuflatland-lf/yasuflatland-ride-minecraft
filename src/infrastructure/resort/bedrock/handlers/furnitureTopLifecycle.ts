import { system } from "@minecraft/server";
import {
  FURNITURE_SPEC,
  FURNITURE_TOP_SYNC_TICKS,
} from "../../../../domain/resort/furniture";
import { asFurnitureId, type FurnitureId } from "../../../../domain/resort/ids";
import { allDimensions } from "../../../shared/engine/dimensions";
import { registerLaidLayerLifecycle } from "../../../shared/laid/laidLayerLifecycle";
import { FURNITURE_IDS, furnitureKindOf } from "../../identifiers";
import type { BedrockFurnitureWorld } from "../bedrockFurnitureWorld";

export function registerFurnitureTopLifecycle(
  adapter: BedrockFurnitureWorld,
): void {
  const hasTop = (typeId: string) => {
    const kind = furnitureKindOf(typeId, "entity");
    return kind !== undefined && FURNITURE_SPEC[kind].top !== undefined;
  };
  const { retryCleared } = registerLaidLayerLifecycle<FurnitureId>({
    owns: hasTop,
    idOf: (entity) => asFurnitureId(entity.id),
    remember: (entity) => adapter.remember(entity),
    isLoaded: (id) => adapter.entity(id) !== undefined,
    clear: (id) => adapter.clearTop(id),
    ownerAt: (dimension, cell, typeId) =>
      adapter.ownerAt(dimension, cell, typeId),
  });
  system.runInterval(() => {
    for (const dimension of allDimensions()) {
      for (const { entity: type } of Object.values(FURNITURE_IDS)) {
        if (!hasTop(type)) continue;
        for (const entity of dimension.getEntities({ type }))
          adapter.layTop(asFurnitureId(entity.id));
      }
    }
    retryCleared();
  }, FURNITURE_TOP_SYNC_TICKS);
}
