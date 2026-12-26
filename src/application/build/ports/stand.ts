import type { PasteSpot } from "../../../domain/build/clipboard/spot";
import type { PlayerId } from "../../../domain/shared/ids";

export interface StandReader {
  standOf(playerId: PlayerId): PasteSpot | undefined;
}
