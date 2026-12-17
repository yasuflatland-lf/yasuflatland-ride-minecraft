import type { PlayerId } from "../../domain/shared/ids";
import type { CarriedSlot, CarriedStack } from "../../domain/toolbox/putAway";
import {
  itemsToGive,
  type StockItem,
  TAKE_ALL_GROUPS,
  type ToolboxGroup,
  type ToolboxStock,
  type ToolItemId,
} from "../../domain/toolbox/stock";

export interface ToolboxInventory {
  carried(playerId: PlayerId): ReadonlySet<string> | undefined;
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

export class OpenToolbox {
  constructor(
    private readonly stock: ToolboxStock,
    private readonly menus: ToolboxMenus,
    private readonly inventory: ToolboxInventory,
    private readonly feedback: ToolboxFeedback,
    private readonly putToolsAway: (playerId: PlayerId) => void,
  ) {}

  async run(playerId: PlayerId): Promise<void> {
    const group = await this.menus.chooseGroup(playerId);
    if (!group) return;
    if (group === "putAway") {
      this.putToolsAway(playerId);
      return;
    }
    const items = this.stock[group];
    const takeAll = TAKE_ALL_GROUPS.includes(group);
    const choice = await this.menus.chooseItem(playerId, group, items, takeAll);
    if (!choice || (choice === "all" && !takeAll)) return;
    const carried = this.inventory.carried(playerId);
    if (!carried) return;
    const selected =
      choice === "all" ? items : items.filter((item) => item.id === choice);
    const ids = itemsToGive(selected, carried);
    if (ids.length) this.inventory.give(playerId, ids);
    else this.feedback.alreadyCarried(playerId);
  }
}
