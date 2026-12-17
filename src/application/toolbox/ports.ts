import type { PlayerId } from "../../domain/shared/ids";
import type { CarriedSlot, CarriedStack } from "../../domain/toolbox/carried";
import type { PlayMode } from "../../domain/toolbox/grant";
import type {
  StockItem,
  ToolboxGroup,
  ToolItemId,
} from "../../domain/toolbox/stock";

export interface ToolboxInventory {
  stacks(playerId: PlayerId): readonly CarriedStack[] | undefined;
  heldSlot(playerId: PlayerId): CarriedSlot | undefined;
  clear(playerId: PlayerId, slots: readonly CarriedSlot[]): void;
  give(playerId: PlayerId, ids: readonly ToolItemId[]): void;
}

export interface ToolboxMenus {
  chooseGroup(
    playerId: PlayerId,
  ): Promise<ToolboxGroup | "putAway" | undefined>;
  chooseItem(
    playerId: PlayerId,
    group: ToolboxGroup,
    items: readonly StockItem[],
    takeAll: boolean,
  ): Promise<ToolItemId | "all" | undefined>;
}

export interface ToolboxFeedback {
  alreadyCarried(playerId: PlayerId): void;
  putAway(playerId: PlayerId, count: number): void;
  nothingToPutAway(playerId: PlayerId): void;
}

export interface ToolboxPlayers {
  modeOf(playerId: PlayerId): PlayMode | undefined;
}
