import type { PlayerId } from "../../domain/shared/ids";
import { slotsOf } from "../../domain/toolbox/carried";
import { TOOLBOX_SPEC } from "../../domain/toolbox/spec";
import type { ToolItemId } from "../../domain/toolbox/stock";
import { toolboxChange } from "../../domain/toolbox/sync";
import type { ToolboxDrops, ToolboxInventory, ToolboxPlayers } from "./ports";

export class SyncToolbox {
  constructor(
    private readonly players: ToolboxPlayers,
    private readonly inventory: ToolboxInventory,
    private readonly drops: ToolboxDrops,
    private readonly toolbox: ToolItemId,
  ) {}

  run(playerId: PlayerId): void {
    const decision = this.decide(playerId);
    if (decision?.change === "give")
      this.inventory.give(playerId, [this.toolbox]);
    if (decision?.change === "remove")
      this.inventory.clear(playerId, decision.slots);
  }

  grantIfMissing(playerId: PlayerId): void {
    if (this.decide(playerId)?.change === "give") {
      this.inventory.give(playerId, [this.toolbox]);
    }
  }

  private decide(playerId: PlayerId) {
    const mode = this.players.modeOf(playerId);
    if (!mode) return;
    const stacks = this.inventory.stacks(playerId);
    if (!stacks) return;
    const slots = slotsOf(stacks, this.toolbox);
    const carried = slots.length > 0;
    const atFeet =
      !carried &&
      this.drops.liesNear(playerId, this.toolbox, TOOLBOX_SPEC.atFeetRadius);
    return { change: toolboxChange(mode, { carried, atFeet }), slots };
  }
}
