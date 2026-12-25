import { world } from "@minecraft/server";
import { OpenToolbox } from "../../application/toolbox/openToolbox";
import type { ToolboxFeedback } from "../../application/toolbox/ports";
import { PutToolsAway } from "../../application/toolbox/putToolsAway";
import { RecheckToolboxNearby } from "../../application/toolbox/recheckToolboxNearby";
import { SyncToolbox } from "../../application/toolbox/syncToolbox";
import { asPlayerId } from "../../domain/shared/ids";
import { TOOLBOX_SPEC } from "../../domain/toolbox/spec";
import { asToolItemId, type ToolboxStock } from "../../domain/toolbox/stock";
import { mountOf } from "../shared/engine/mount";
import { showActionBar } from "../shared/engine/players";
import { FormGuard } from "../shared/forms/formGuard";
import { registerFormItem } from "../shared/forms/formItem";
import { toolboxDrops } from "./drops";
import { registerToolboxPickup } from "./handlers/pickup";
import { registerToolboxSync } from "./handlers/sync";
import { toolboxInventory } from "./inventory";
import type { MenuEntryOverrides } from "./itemEntry";
import { TOOLBOX_TYPE, toolboxMenus } from "./menus";
import { toolboxPlayers } from "./players";

const feedback: ToolboxFeedback = {
  alreadyCarried(playerId) {
    showActionBar(playerId, { translate: "yasu_ride.toolbox.already_carried" });
  },
  putAway(playerId, count) {
    showActionBar(playerId, {
      translate: "yasu_ride.toolbox.put_away_count",
      with: [String(count)],
    });
  },
  nothingToPutAway(playerId) {
    showActionBar(playerId, {
      translate: "yasu_ride.toolbox.nothing_to_put_away",
    });
  },
};

export function installToolbox({
  stock,
  entries,
}: {
  stock: ToolboxStock;
  entries: MenuEntryOverrides;
}): void {
  const boxId = asToolItemId(TOOLBOX_TYPE);
  const sync = new SyncToolbox(
    toolboxPlayers,
    toolboxInventory,
    toolboxDrops,
    boxId,
  );
  registerToolboxSync(sync);
  registerToolboxPickup(
    new RecheckToolboxNearby(toolboxPlayers, sync),
    TOOLBOX_TYPE,
  );
  const guard = new FormGuard({
    label: "Ride Toolbox",
    pressWindow: TOOLBOX_SPEC.pressWindow,
  });
  const putToolsAway = new PutToolsAway(
    stock,
    boxId,
    toolboxInventory,
    feedback,
  );
  const open = new OpenToolbox(
    stock,
    toolboxMenus(entries),
    toolboxInventory,
    feedback,
    (playerId) => putToolsAway.run(playerId),
  );
  registerFormItem({
    typeId: TOOLBOX_TYPE,
    guard,
    open: (playerId) => open.run(playerId),
    claimsEntityPress: (player) => mountOf(player) !== undefined,
  });
  world.afterEvents.playerLeave.subscribe(({ playerId }) =>
    guard.forget(asPlayerId(playerId)),
  );
}
