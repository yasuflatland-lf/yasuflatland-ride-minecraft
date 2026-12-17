import type { ToolboxMenus } from "../../application/toolbox/openToolbox";
import { TOOLBOX_GROUPS, type ToolItemId } from "../../domain/toolbox/stock";
import { chooseFromFormResult } from "../shared/choiceForm";
import { id } from "../shared/identifiers";
import { playerById } from "../shared/players";
import { itemEntry } from "./itemEntry";

export const TOOLBOX_TYPE = id("toolbox");

const groupEntries = [
  ...TOOLBOX_GROUPS.map((id) => ({ id, textKey: `yasu_ride.toolbox.${id}` })),
  { id: "putAway", textKey: "yasu_ride.toolbox.put_away" },
] as const;

export const toolboxMenus: ToolboxMenus = {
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
    const entries = items.map((item) => itemEntry(item.id));
    const all = { id: "all", textKey: "yasu_ride.toolbox.take_all" } as const;
    const result = await chooseFromFormResult<ToolItemId | "all">(
      player,
      `yasu_ride.toolbox.${group}`,
      takeAll ? [all, ...entries] : entries,
      group === "vehicles"
        ? { translate: "yasu_ride.toolbox.fleet_limits" }
        : undefined,
    );
    if (result.status === "answered") return result.choice;
  },
};
