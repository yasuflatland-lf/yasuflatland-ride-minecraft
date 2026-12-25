import type { PlayerId } from "../../domain/shared/ids";
import { TOOLBOX_SPEC } from "../../domain/toolbox/spec";
import type { ToolboxPlayers } from "./ports";
import type { SyncToolbox } from "./syncToolbox";

export class RecheckToolboxNearby {
  constructor(
    private readonly players: ToolboxPlayers,
    private readonly sync: SyncToolbox,
  ) {}

  run(pickerId: PlayerId): void {
    for (const id of this.players.near(pickerId, TOOLBOX_SPEC.recheckRadius)) {
      this.sync.grantIfMissing(id);
    }
  }
}
