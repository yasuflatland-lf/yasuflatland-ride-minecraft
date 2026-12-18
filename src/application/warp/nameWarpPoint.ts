import type { PlayerId } from "../../domain/shared/ids";
import type { WarpPointId } from "../../domain/warp/ids";
import type { WarpName } from "../../domain/warp/warpName";
import { renamePoint } from "../../domain/warp/warpRegistry";
import { askWarpName } from "./askWarpName";
import type { WarpFeedback } from "./ports/feedback";
import type { WarpMenus } from "./ports/menus";
import type { WarpRegistryStore } from "./ports/registryStore";
import type { WarpTicks } from "./ports/ticks";

export type NameWarpPointPorts = Readonly<{
  store: WarpRegistryStore;
  menus: WarpMenus;
  feedback: WarpFeedback;
  ticks: WarpTicks;
}>;

export async function nameWarpPoint(
  ports: NameWarpPointPorts,
  playerId: PlayerId,
  pointId: WarpPointId,
  current?: WarpName,
): Promise<"named" | "kept" | "unavailable"> {
  let taken: WarpName | undefined;
  for (;;) {
    const name = await askWarpName(
      ports.menus,
      ports.ticks,
      playerId,
      current,
      taken,
    );
    if (!name) return "kept";
    const registry = ports.store.load();
    if (!registry) {
      ports.feedback.registryUnreadable(playerId);
      return "unavailable";
    }
    const renamed = renamePoint(registry, pointId, name);
    if (renamed.ok) {
      ports.store.save(renamed.registry);
      return "named";
    }
    if (renamed.reason === "gone") return "kept";
    taken = name;
  }
}
