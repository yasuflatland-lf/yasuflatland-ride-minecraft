import type { Cell } from "../../domain/shared/cells";
import type { DimensionId, PlayerId } from "../../domain/shared/ids";
import { pointAt } from "../../domain/warp/warpRegistry";
import { type NameWarpPointPorts, nameWarpPoint } from "./nameWarpPoint";
import type { WarpFeedback } from "./ports/feedback";
import type { WarpMenus } from "./ports/menus";
import type { WarpRegistryStore } from "./ports/registryStore";
import type { WarpTicks } from "./ports/ticks";

export class RenameWarpPoint {
  constructor(
    private readonly store: WarpRegistryStore,
    private readonly menus: WarpMenus,
    private readonly feedback: WarpFeedback,
    private readonly ticks: WarpTicks,
  ) {}

  async run({
    playerId,
    dimension,
    cell,
  }: {
    playerId: PlayerId;
    dimension: DimensionId;
    cell: Cell;
  }): Promise<void> {
    const registry = this.store.load();
    if (!registry) {
      this.feedback.registryUnreadable(playerId);
      return;
    }
    const point = pointAt(registry, dimension, cell);
    if (!point) return;
    const { store, menus, feedback, ticks } = this;
    const ports: NameWarpPointPorts = { store, menus, feedback, ticks };
    await nameWarpPoint(ports, playerId, point.id, point.name);
  }
}
