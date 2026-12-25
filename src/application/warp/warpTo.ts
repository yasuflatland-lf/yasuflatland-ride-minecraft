import type { Cell } from "../../domain/shared/cells";
import type { PlayerId } from "../../domain/shared/ids";
import { ticks } from "../../domain/shared/ticks";
import type { WarpPointId } from "../../domain/warp/ids";
import { betterLanding, chooseLanding } from "../../domain/warp/landing";
import { WARP_SPEC } from "../../domain/warp/spec";
import type { WarpPoint } from "../../domain/warp/warpPoint";
import { findPoint, removePoint } from "../../domain/warp/warpRegistry";
import type { WarpFeedback } from "./ports/feedback";
import type { WarpRegistryStore } from "./ports/registryStore";
import type { WarpTicks } from "./ports/ticks";
import type { WarpWorld } from "./ports/world";

export class WarpTo {
  private readonly latest = new Map<PlayerId, number>();
  private counter = 0;

  constructor(
    private readonly store: WarpRegistryStore,
    private readonly world: WarpWorld,
    private readonly feedback: WarpFeedback,
    private readonly ticks: WarpTicks,
  ) {}

  async run(playerId: PlayerId, pointId: WarpPointId): Promise<void> {
    const token = ++this.counter;
    this.latest.set(playerId, token);
    try {
      const registry = this.store.load();
      if (!registry) {
        this.feedback.registryUnreadable(playerId);
        return;
      }
      const point = findPoint(registry, pointId);
      if (!point) return;
      const presence = this.world.presence(point);
      if (presence === "gone") {
        this.removeGone(playerId, point);
        return;
      }
      const first = chooseLanding(point.cell, (feet) =>
        this.world.isStandable(point.dimension, feet),
      );
      if (!this.world.teleport(playerId, point.dimension, first)) {
        this.feedback.teleportFailed(playerId);
        return;
      }
      if (presence === "unloaded")
        await this.settleArrival(playerId, point, first, token);
    } finally {
      if (this.latest.get(playerId) === token) this.latest.delete(playerId);
    }
  }

  private async settleArrival(
    playerId: PlayerId,
    point: WarpPoint,
    first: Cell,
    token: number,
  ): Promise<void> {
    let elapsed = 0;
    while (this.latest.get(playerId) === token) {
      const arrival = this.world.presence(point);
      if (arrival !== "unloaded" || elapsed >= WARP_SPEC.arrivalCheckMaxTicks) {
        const second = betterLanding(first, point.cell, (feet) =>
          this.world.isStandable(point.dimension, feet),
        );
        if (second) this.world.teleport(playerId, point.dimension, second);
        if (arrival === "gone") this.removeGone(playerId, point);
        return;
      }
      const step = ticks(
        Math.min(
          WARP_SPEC.arrivalCheckTicks,
          WARP_SPEC.arrivalCheckMaxTicks - elapsed,
        ),
      );
      await this.ticks.wait(step);
      elapsed += step;
    }
  }

  private removeGone(playerId: PlayerId, point: WarpPoint): void {
    const registry = this.store.load();
    if (!registry) {
      this.feedback.registryUnreadable(playerId);
      return;
    }
    if (findPoint(registry, point.id))
      this.store.save(removePoint(registry, point.id));
    this.feedback.pointGone(playerId, point);
  }
}
