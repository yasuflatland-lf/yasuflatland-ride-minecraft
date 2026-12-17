import { world } from "@minecraft/server";
import { GrantToolbox } from "../../application/toolbox/grantToolbox";
import {
  OpenToolbox,
  type ToolboxFeedback,
} from "../../application/toolbox/openToolbox";
import { asPlayerId } from "../../domain/shared/ids";
import { TOOLBOX_SPEC } from "../../domain/toolbox/spec";
import type { ToolboxStock, ToolItemId } from "../../domain/toolbox/stock";
import { FormGuard } from "../shared/formGuard";
import { registerFormItem } from "../shared/formItem";
import { mountOf } from "../shared/mount";
import { showActionBar } from "../shared/players";
import { registerToolboxGrant } from "./handlers/grant";
import { toolboxInventory } from "./inventory";
import { TOOLBOX_TYPE, toolboxMenus } from "./menus";
import { toolboxPlayers } from "./players";

const feedback: ToolboxFeedback = {
  alreadyCarried(playerId) {
    showActionBar(playerId, { translate: "yasu_ride.toolbox.already_carried" });
  },
};

export function installToolbox({ stock }: { stock: ToolboxStock }): void {
  registerToolboxGrant(
    new GrantToolbox(
      toolboxPlayers,
      toolboxInventory,
      TOOLBOX_TYPE as ToolItemId,
    ),
  );
  const guard = new FormGuard({
    label: "Ride Toolbox",
    pressWindow: TOOLBOX_SPEC.pressWindow,
  });
  const open = new OpenToolbox(stock, toolboxMenus, toolboxInventory, feedback);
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
