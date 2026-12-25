import { GameMode } from "@minecraft/server";
import type { ToolboxPlayers } from "../../application/toolbox/ports";
import { asPlayerId } from "../../domain/shared/ids";
import { playerById } from "../shared/engine/players";

export const toolboxPlayers: ToolboxPlayers = {
  near(playerId, radius) {
    try {
      const player = playerById(playerId);
      if (!player?.isValid) return [];
      return player.dimension
        .getPlayers({ location: player.location, maxDistance: radius })
        .filter((other) => other.id !== playerId)
        .map((other) => asPlayerId(other.id));
    } catch {
      return [];
    }
  },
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
