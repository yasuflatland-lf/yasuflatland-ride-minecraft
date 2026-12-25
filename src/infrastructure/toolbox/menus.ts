import type { ToolboxMenus } from "../../application/toolbox/ports";
import { TOOLBOX_GROUPS, type ToolItemId } from "../../domain/toolbox/stock";
import { playerById } from "../shared/engine/players";
import { chooseFromFormResult } from "../shared/forms/choiceForm";
import { id } from "../shared/identifiers";
import { itemEntry, type MenuEntryOverrides } from "./itemEntry";

export const TOOLBOX_TYPE = id("toolbox");

const groupEntries = [
  ...TOOLBOX_GROUPS.map((group) => ({
    id: group,
    textKey: `yasu_ride.toolbox.${group}`,
  })),
  { id: "putAway", textKey: "yasu_ride.toolbox.put_away" },
] as const;
const takeAllEntry = {
  id: "all",
  textKey: "yasu_ride.toolbox.take_all",
} as const;

export function toolboxMenus(entries: MenuEntryOverrides): ToolboxMenus {
  return {
    async chooseGroup(playerId) {
      const player = playerById(playerId);
      if (!player?.isValid) return;
      const result = await chooseFromFormResult(
        player,
        `item.${TOOLBOX_TYPE}.name`,
        groupEntries,
      );
      if (result.status === "answered") return result.choice;
    },
    async chooseItem(playerId, group, items, takeAll) {
      const player = playerById(playerId);
      if (!player?.isValid) return;
      const buttons = items.map((item) => itemEntry(item.id, entries));
      const result = await chooseFromFormResult<ToolItemId | "all">(
        player,
        `yasu_ride.toolbox.${group}`,
        takeAll ? [takeAllEntry, ...buttons] : buttons,
        group === "vehicles"
          ? { translate: "yasu_ride.toolbox.fleet_limits" }
          : undefined,
      );
      if (result.status === "answered") return result.choice;
    },
  };
}
