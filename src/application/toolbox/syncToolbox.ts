import type { PlayerId } from "../../domain/shared/ids";
import { slotsOf } from "../../domain/toolbox/carried";
import type { ToolItemId } from "../../domain/toolbox/stock";
import { toolboxChange } from "../../domain/toolbox/sync";
import type { ToolboxInventory, ToolboxPlayers } from "./ports";

export class SyncToolbox {
  constructor(
    private readonly players: ToolboxPlayers,
    private readonly inventory: ToolboxInventory,
    private readonly toolbox: ToolItemId,
  ) {}

  run(playerId: PlayerId): void {
    const mode = this.players.modeOf(playerId);
    if (!mode) return;
    const stacks = this.inventory.stacks(playerId);
    if (!stacks) return;
    const slots = slotsOf(stacks, this.toolbox);
    const change = toolboxChange(mode, slots.length > 0);
    if (change === "give") this.inventory.give(playerId, [this.toolbox]);
    if (change === "remove") this.inventory.clear(playerId, slots);
  }
}
