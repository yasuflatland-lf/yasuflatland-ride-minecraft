import { GameMode } from "@minecraft/server";
import type { ToolboxPlayers } from "../../application/toolbox/grantToolbox";
import { playerById } from "../shared/players";

export const toolboxPlayers: ToolboxPlayers = {
  modeOf(playerId) {
    const player = playerById(playerId);
    if (!player?.isValid) return;
    switch (player.getGameMode()) {
      case GameMode.Survival:
        return "survival";
      case GameMode.Adventure:
        return "adventure";
      case GameMode.Creative:
        return "creative";
      case GameMode.Spectator:
        return "spectator";
    }
  },
};
