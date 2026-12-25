import {
  legacyTentClearCells,
  legacyTentExit,
} from "../../domain/camp/legacyTent";
import { legacyTents } from "../../domain/camp/tentRegistry";
import type { LegacyTentWorld } from "./ports/legacyTent";
import { removeTent } from "./removeTent";

export class FoldLegacyTents {
  constructor(private readonly world: LegacyTentWorld) {}

  execute(): number {
    let deferred = 0;
    for (const entry of legacyTents(this.world.listTents())) {
      try {
        if (!this.world.anchorLoaded(entry)) {
          deferred++;
          continue;
        }
        this.world.ejectPlayers(
          entry.dimensionId,
          legacyTentClearCells(entry.pose),
          legacyTentExit(entry.pose),
        );
        // The playerless refund needs the entity or registry location.
        const itemReturn = this.world.itemReturnOf(entry.id, undefined);
        removeTent(this.world, entry.id, entry);
        if (itemReturn !== undefined) this.world.returnItem(itemReturn);
      } catch {
        // A failed tent must not prevent other loaded tents from folding.
        deferred++;
      }
    }
    return deferred;
  }
}
