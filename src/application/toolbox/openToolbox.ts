import type { PlayerId } from "../../domain/shared/ids";
import { carriedIds } from "../../domain/toolbox/carried";
import {
  itemsToGive,
  TAKE_ALL_GROUPS,
  type ToolboxStock,
} from "../../domain/toolbox/stock";
import type { ToolboxFeedback, ToolboxInventory, ToolboxMenus } from "./ports";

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
    const stacks = this.inventory.stacks(playerId);
    if (!stacks) return;
    const selected =
      choice === "all" ? items : items.filter((item) => item.id === choice);
    const ids = itemsToGive(selected, carriedIds(stacks));
    if (ids.length) this.inventory.give(playerId, ids);
    else this.feedback.alreadyCarried(playerId);
  }
}
