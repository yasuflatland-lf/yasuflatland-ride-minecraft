// Forgets a killed tent. While the registry is rebuilding, it registers an unknown
// tent entity again. Otherwise it removes the entity with its cells (ADR 0125, 0131).
import {
  type Entity,
  EntityInitializationCause,
  system,
  world,
} from "@minecraft/server";
import {
  asTentId,
  type TentBlock,
  type TentId,
} from "../../../../domain/camp/tent";
import {
  rebuiltEntry,
  unknownTentAction,
} from "../../../../domain/camp/tentRegistry";
import { asDimensionId } from "../../../../domain/shared/ids";
import { chunkLoadedAt } from "../../../shared/engine/blocks";
import { allDimensions } from "../../../shared/engine/dimensions";
import type { CellLayer } from "../../../shared/laid/laidCells";
import { TENT_TYPE } from "../../identifiers";
import type { DynamicPropertyTentRegistry } from "../../persistence/tentRegistry";

export function registerTentLifecycle(
  registry: DynamicPropertyTentRegistry,
  blocks: CellLayer<TentId, TentBlock>,
): { adoptLoaded(): void } {
  world.beforeEvents.entityRemove.subscribe((ev) => {
    const tent = ev.removedEntity;
    if (tent.typeId !== TENT_TYPE) return;
    const id = asTentId(tent.id);
    const dimension = tent.dimension;
    const location = { ...tent.location };
    // Before events are read-only. A removal in a loaded chunk is a kill or a
    // take-down, not an unload (ADR 0125).
    system.run(() => {
      if (chunkLoadedAt(dimension, location)) registry.remove(id);
    });
  });
  const resolveUnknown = (entity: Entity) => {
    if (
      entity.isValid &&
      entity.typeId === TENT_TYPE &&
      !registry.all().some((e) => e.id === entity.id)
    ) {
      const id = asTentId(entity.id);
      if (unknownTentAction(registry.rebuilding) === "adopt") {
        const entry = rebuiltEntry(
          id,
          asDimensionId(entity.dimension.id),
          entity.location,
          entity.getRotation().y,
        );
        try {
          registry.add(entry);
        } catch {
          // Retry on load or restart. One failed write must not stop other tents or legacy folding.
        }
        return;
      }
      // A tent taken down before its entity loaded may still have cells laid
      // in the world. Clearing from its saved cells keeps a layer entry for the
      // ones still unloaded, which clearGone clears later (it is not live).
      blocks.lay(id, entity, []);
      entity.remove();
    }
  };
  world.afterEvents.entityLoad.subscribe((ev) => resolveUnknown(ev.entity));
  world.afterEvents.entitySpawn.subscribe((ev) => {
    if (ev.cause === EntityInitializationCause.Loaded)
      resolveUnknown(ev.entity);
  });
  return {
    adoptLoaded() {
      if (!registry.rebuilding) return;
      for (const dimension of allDimensions()) {
        for (const entity of dimension.getEntities({ type: TENT_TYPE }))
          resolveUnknown(entity);
      }
    },
  };
}
