import type { PlayerId } from "../../domain/shared/ids";
import type { WarpPointId } from "../../domain/warp/ids";
import type { WarpName } from "../../domain/warp/warpName";
import { findPoint, renamePoint } from "../../domain/warp/warpRegistry";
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
  const name = await askWarpName(ports.menus, ports.ticks, playerId, current);
  if (!name) return "kept";
  const registry = ports.store.load();
  if (!registry) {
    ports.feedback.registryUnreadable(playerId);
    return "unavailable";
  }
  if (!findPoint(registry, pointId)) return "kept";
  ports.store.save(renamePoint(registry, pointId, name));
  return "named";
}
