import type { PlayerId } from "../../domain/shared/ids";
import { planPutAway } from "../../domain/toolbox/putAway";
import type { ToolboxStock, ToolItemId } from "../../domain/toolbox/stock";
import type { ToolboxFeedback, ToolboxInventory } from "./ports";

export class PutToolsAway {
  constructor(
    private readonly stock: ToolboxStock,
    private readonly boxId: ToolItemId,
    private readonly inventory: ToolboxInventory,
    private readonly feedback: ToolboxFeedback,
  ) {}

  run(playerId: PlayerId): void {
    // Keep the read and clear in the same tick so a moved item cannot be deleted.
    const stacks = this.inventory.stacks(playerId);
    if (!stacks) return;
    const heldSlot = this.inventory.heldSlot(playerId);
    const { clear, count } = planPutAway(stacks, this.stock, {
      id: this.boxId,
      heldSlot,
    });
    if (clear.length) this.inventory.clear(playerId, clear);
    if (count) this.feedback.putAway(playerId, count);
    else this.feedback.nothingToPutAway(playerId);
  }
}
