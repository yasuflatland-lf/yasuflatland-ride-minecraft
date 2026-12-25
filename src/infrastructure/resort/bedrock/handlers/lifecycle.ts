import { system } from "@minecraft/server";
import type { SyncParasolCeilings } from "../../../../application/resort/syncParasolCeilings";
import { asParasolId, type ParasolId } from "../../../../domain/resort/ids";
import { PARASOL_SPEC } from "../../../../domain/resort/spec";
import { loadedEntityIds } from "../../../shared/engine/entities";
import { registerLaidLayerLifecycle } from "../../../shared/laid/laidLayerLifecycle";
import { BEACH_PARASOL } from "../../identifiers";
import type { BedrockParasolWorld } from "../bedrockParasolWorld";

export function registerParasolLifecycle(
  adapter: BedrockParasolWorld,
  sync: SyncParasolCeilings,
): void {
  const { retryCleared } = registerLaidLayerLifecycle<ParasolId>({
    owns: (typeId) => typeId === BEACH_PARASOL,
    idOf: (entity) => asParasolId(entity.id),
    remember: (entity) => adapter.remember(entity),
    isLoaded: (id) => adapter.entity(id) !== undefined,
    clear: (id) => adapter.clearCeiling(id),
    ownerAt(dimension, cell, typeId) {
      const owner = adapter.ceilingOwner(dimension, cell, typeId);
      return owner === undefined ? undefined : asParasolId(owner);
    },
  });
  system.runInterval(() => {
    sync.execute(loadedEntityIds(BEACH_PARASOL).map(asParasolId));
    retryCleared();
  }, PARASOL_SPEC.ceilingSyncTicks);
}
