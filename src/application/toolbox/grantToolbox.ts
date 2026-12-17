import type { PlayerId } from "../../domain/shared/ids";
import { carriedIds } from "../../domain/toolbox/carried";
import { owesToolbox } from "../../domain/toolbox/grant";
import type { ToolItemId } from "../../domain/toolbox/stock";
import type { ToolboxInventory, ToolboxPlayers } from "./ports";

export class GrantToolbox {
  constructor(
    private readonly players: ToolboxPlayers,
    private readonly inventory: ToolboxInventory,
    private readonly toolbox: ToolItemId,
  ) {}

  run(playerId: PlayerId): void {
    const mode = this.players.modeOf(playerId);
    if (!mode) return;
    const stacks = this.inventory.stacks(playerId);
    if (stacks && owesToolbox(mode, carriedIds(stacks).has(this.toolbox)))
      this.inventory.give(playerId, [this.toolbox]);
  }
}
