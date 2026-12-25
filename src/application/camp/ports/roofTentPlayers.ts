import type { PlayerId } from "../../../domain/shared/ids";

export type RoofTentHint = "seated" | "sneak";

export interface RoofTentPlayers {
  isOnline(playerId: PlayerId): boolean;
  isSneaking(playerId: PlayerId): boolean;
  showHint(playerId: PlayerId, hint: RoofTentHint): void;
}
