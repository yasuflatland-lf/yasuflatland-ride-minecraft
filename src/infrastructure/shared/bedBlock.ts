// A feature may pass spawnCellFor to look up the owner and its spawn cell; the tent passes none (ADR 0092, 0133, 0182).
import { system } from "@minecraft/server";
import type { SleepInBed } from "../../application/shared/sleepInBed";
import { type Cell, cellOf } from "../../domain/shared/cells";
import {
  asDimensionId,
  asPlayerId,
  type DimensionId,
} from "../../domain/shared/ids";

// A custom component id registers only once at startup, so each feature passes its own.
export function registerBedBlock(
  componentId: string,
  bed: SleepInBed,
  spawnCellFor: (dimensionId: DimensionId, cell: Cell) => Cell | undefined = (
    _dimensionId,
    cell,
  ) => cell,
): void {
  system.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => {
    blockComponentRegistry.registerCustomComponent(componentId, {
      onPlayerInteract: (ev) => {
        if (!ev.player) return;
        const dimensionId = asDimensionId(ev.dimension.id);
        const cell = cellOf(ev.block.location);
        bed.execute({
          playerId: asPlayerId(ev.player.id),
          dimensionId,
          cell: spawnCellFor(dimensionId, cell) ?? cell,
        });
      },
    });
  });
}
