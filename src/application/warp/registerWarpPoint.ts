import type { Cell } from "../../domain/shared/cells";
import type { DimensionId, PlayerId } from "../../domain/shared/ids";
import { asWarpPointId, type WarpPointId } from "../../domain/warp/ids";
import { defaultWarpName, type WarpName } from "../../domain/warp/warpName";
import {
  addPoint,
  findPoint,
  pointAt,
  pointsOf,
  setOwner,
  type WarpRegistry,
} from "../../domain/warp/warpRegistry";
import { type NameWarpPointPorts, nameWarpPoint } from "./nameWarpPoint";
import type { WarpFeedback } from "./ports/feedback";
import type { WarpMenus } from "./ports/menus";
import type { WarpPlayers } from "./ports/players";
import type { WarpRegistryStore } from "./ports/registryStore";
import type { WarpTicks } from "./ports/ticks";

export class RegisterWarpPoint {
  // Pending forms can outlive a point, including across use case instances.
  private static nextId = 1;

  constructor(
    private readonly store: WarpRegistryStore,
    private readonly players: WarpPlayers,
    private readonly menus: WarpMenus,
    private readonly feedback: WarpFeedback,
    private readonly ticks: WarpTicks,
  ) {}

  async run(command: {
    playerId: PlayerId;
    dimension: DimensionId;
    cell: Cell;
  }): Promise<"registered" | "full" | "unavailable"> {
    const { playerId, dimension, cell } = command;
    const registry = this.store.load();
    if (!registry) {
      this.feedback.registryUnreadable(playerId);
      return "unavailable";
    }
    const owner = this.players.nameOf(playerId) ?? "";
    const point = pointAt(registry, dimension, cell);
    if (point) {
      return this.saveAndName(
        setOwner(registry, point.id, owner),
        playerId,
        point.id,
        point.name,
      );
    }
    let id = asWarpPointId(`warp-${RegisterWarpPoint.nextId++}`);
    while (findPoint(registry, id))
      id = asWarpPointId(`warp-${RegisterWarpPoint.nextId++}`);
    const name = defaultWarpName(pointsOf(registry).map((point) => point.name));
    const added = addPoint(registry, {
      id,
      name,
      owner,
      dimension,
      cell,
    });
    if (!added.ok) {
      this.feedback.registryFull(playerId);
      return "full";
    }
    return this.saveAndName(added.registry, playerId, id);
  }

  private async saveAndName(
    registry: WarpRegistry,
    playerId: PlayerId,
    id: WarpPointId,
    current?: WarpName,
  ): Promise<"registered" | "unavailable"> {
    try {
      this.store.save(registry);
    } catch {
      this.feedback.registrationFailed(playerId);
      return "unavailable";
    }
    // Naming can fail after registration. Refunding then would remove a saved point's block.
    const { store, menus, feedback, ticks } = this;
    const ports: NameWarpPointPorts = { store, menus, feedback, ticks };
    await nameWarpPoint(ports, playerId, id, current);
    return "registered";
  }
}
