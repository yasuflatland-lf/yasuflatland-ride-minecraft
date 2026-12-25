import type { PlayerId } from "../../domain/shared/ids";
import type { CarriedSlot, CarriedStack } from "../../domain/toolbox/carried";
import type {
  StockItem,
  ToolboxGroup,
  ToolItemId,
} from "../../domain/toolbox/stock";
import type { PlayMode } from "../../domain/toolbox/sync";

export interface ToolboxInventory {
  stacks(playerId: PlayerId): readonly CarriedStack[] | undefined;
  heldSlot(playerId: PlayerId): CarriedSlot | undefined;
  clear(playerId: PlayerId, slots: readonly CarriedSlot[]): void;
  give(playerId: PlayerId, ids: readonly ToolItemId[]): void;
}

export interface ToolboxDrops {
  liesNear(playerId: PlayerId, id: ToolItemId, radius: number): boolean;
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
  near(playerId: PlayerId, radius: number): PlayerId[];
}
