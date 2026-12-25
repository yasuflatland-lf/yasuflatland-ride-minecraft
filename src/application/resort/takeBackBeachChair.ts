import { canTakeBack } from "../../domain/resort/beachChair";
import type { BeachChairId } from "../../domain/resort/ids";
import { BEACH_CHAIR_SPEC } from "../../domain/resort/spec";
import type { PlayerId } from "../../domain/shared/ids";
import { gearTakeBack } from "../shared/gearTakeBack";
import type { BeachChairTakeBackWorld } from "./ports/beachChairWorld";

export class TakeBackBeachChair {
  private readonly takeBack;

  constructor(private readonly world: BeachChairTakeBackWorld) {
    this.takeBack = gearTakeBack<
      BeachChairId,
      PlayerId,
      "missing" | "occupied" | "somethingOnTop"
    >({
      rule: BEACH_CHAIR_SPEC.recovery,
      returns: world,
      remove: (id) => this.world.remove(id),
      showHitsLeft: (_id, player, left) =>
        this.world.showHitsLeft(player, left),
      showTaken: (player) => this.world.showTaken(player),
      refusal: (id) => {
        const state = this.world.state(id);
        if (!state) return "missing";
        const allowed = canTakeBack(state);
        return allowed.ok ? undefined : allowed.reason;
      },
      showRefusal: (player, reason) => {
        if (reason !== "missing") this.world.showRefused(player, reason);
      },
    });
  }

  execute(cmd: { id: BeachChairId; player: PlayerId; tick: number }): void {
    this.takeBack.hit(cmd.id, cmd.tick, cmd.player);
  }
}
