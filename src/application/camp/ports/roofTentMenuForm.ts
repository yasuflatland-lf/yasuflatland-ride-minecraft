import type { RoofTentId } from "../../../domain/camp/ids";
import type { MenuResult } from "../../../domain/camp/roofTent/menuPoll";
import type { PlayerId } from "../../../domain/shared/ids";

export interface RoofTentMenuForm {
  show(playerId: PlayerId, tentId: RoofTentId): Promise<MenuResult>;
}
