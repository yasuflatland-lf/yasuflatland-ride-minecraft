import { world } from "@minecraft/server";
import { type Cell, cellOf } from "../../../domain/shared/cells";
import { asDimensionId, type DimensionId } from "../../../domain/shared/ids";

export type LaidBlockOwner = (
  dimensionId: DimensionId,
  cell: Cell,
  typeId: string,
) => string | undefined;

export function registerLaidBlockGuard(owner: LaidBlockOwner): void {
  // destructible_by_mining: false does not stop a Creative player, who breaks any
  // block at once, so breaks of a holder's laid blocks are cancelled here (ADR 0096).
  world.beforeEvents.playerBreakBlock.subscribe((ev) => {
    const { block } = ev;
    const holderId = owner(
      asDimensionId(ev.dimension.id),
      cellOf(block.location),
      block.typeId,
    );
    if (holderId !== undefined) ev.cancel = true;
  });
}
