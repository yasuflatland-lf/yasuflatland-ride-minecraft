import { world } from "@minecraft/server";
import { OpenWarpList } from "../../application/warp/openWarpList";
import { RegisterWarpPoint } from "../../application/warp/registerWarpPoint";
import { RemoveWarpPoint } from "../../application/warp/removeWarpPoint";
import { RenameWarpPoint } from "../../application/warp/renameWarpPoint";
import { TapWarpBlock } from "../../application/warp/tapWarpBlock";
import { WarpTo } from "../../application/warp/warpTo";
import { asPlayerId } from "../../domain/shared/ids";
import { WARP_SPEC } from "../../domain/warp/spec";
import { consoleLogger } from "../shared/consoleLogger";
import { FormGuard } from "../shared/forms/formGuard";
import { registerFormItem } from "../shared/forms/formItem";
import { BedrockWarpBlockTaps } from "./bedrock/bedrockWarpBlockTaps";
import { BedrockWarpFeedback } from "./bedrock/bedrockWarpFeedback";
import { BedrockWarpMenus } from "./bedrock/bedrockWarpMenus";
import { BedrockWarpPlayers } from "./bedrock/bedrockWarpPlayers";
import { BedrockWarpWorld } from "./bedrock/bedrockWarpWorld";
import { SystemWarpTicks } from "./bedrock/systemWarpTicks";
import { registerWarpBlockHits } from "./handlers/blockHits";
import { registerWarpBlockInteract } from "./handlers/blockInteract";
import { registerWarpPlacement } from "./handlers/placement";
import { registerWarpRemoval } from "./handlers/removal";
import { WARP_TOOL_TYPE } from "./identifiers";
import { DynamicPropertyWarpRegistryStore } from "./persistence/dynamicPropertyWarpRegistryStore";

export function installWarp(): void {
  const store = new DynamicPropertyWarpRegistryStore();
  const warpWorld = new BedrockWarpWorld();
  const players = new BedrockWarpPlayers();
  const menus = new BedrockWarpMenus();
  const feedback = new BedrockWarpFeedback();
  const ticks = new SystemWarpTicks();
  const guard = new FormGuard({
    label: "Warp",
    pressWindow: WARP_SPEC.pressDebounceTicks,
  });
  const warpTo = new WarpTo(store, warpWorld, feedback, ticks);
  const list = new OpenWarpList(store, warpWorld, players, menus, feedback, {
    async run(playerId, pointId) {
      // WarpTo teleports before its first wait. Keep the arrival check outside the form guard.
      void warpTo.run(playerId, pointId).catch((error) => {
        consoleLogger.warn(`Warp flow failed: ${error}`);
      });
    },
  });
  registerWarpPlacement(
    new RegisterWarpPoint(store, players, menus, feedback, ticks),
    guard,
  );
  const remove = new RemoveWarpPoint(store);
  registerWarpRemoval(remove);
  registerWarpBlockHits(
    new RenameWarpPoint(store, menus, feedback, ticks),
    guard,
  );
  registerWarpBlockInteract(
    new TapWarpBlock(new BedrockWarpBlockTaps(), remove, ticks),
    list,
    guard,
  );
  registerFormItem({
    typeId: WARP_TOOL_TYPE,
    guard,
    open: (playerId) => list.run(playerId),
  });
  world.afterEvents.playerLeave.subscribe(({ playerId }) =>
    guard.forget(asPlayerId(playerId)),
  );
}
