import type { PlayerId } from "../../domain/shared/ids";
import { owesToolbox, type PlayMode } from "../../domain/toolbox/grant";
import type { ToolItemId } from "../../domain/toolbox/stock";
import type { ToolboxInventory } from "./openToolbox";

export interface ToolboxPlayers {
  modeOf(playerId: PlayerId): PlayMode | undefined;
}

export class GrantToolbox {
  constructor(
    private readonly players: ToolboxPlayers,
    private readonly inventory: ToolboxInventory,
    private readonly toolbox: ToolItemId,
  ) {}

  run(playerId: PlayerId): void {
    const mode = this.players.modeOf(playerId);
    if (!mode) return;
    const carried = this.inventory.carried(playerId);
    if (carried && owesToolbox(mode, carried.has(this.toolbox)))
      this.inventory.give(playerId, [this.toolbox]);
  }
}
