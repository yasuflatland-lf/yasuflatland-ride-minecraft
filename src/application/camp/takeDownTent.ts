// Use case: a hit on a tent from outside; the third in a row while nobody is inside takes it down into its item (ADR 0131).
import { TENT_SPEC } from "../../domain/camp/spec";
import type { TentId } from "../../domain/camp/tent";
import type { PlayerId } from "../../domain/shared/ids";
import { gearTakeBack } from "../shared/gearTakeBack";
import type { TentWorld } from "./ports/tent";
import { releaseTentBlocks } from "./removeTent";

interface TakeDownTentCommand {
  tentId: TentId;
  tick: number;
  /** The player who hit, who is told how many hits are left; none for a test event. */
  playerId?: PlayerId;
}

export class TakeDownTent {
  private readonly takeBack;

  constructor(private readonly world: TentWorld) {
    this.takeBack = gearTakeBack<TentId, PlayerId | undefined, "occupied">({
      rule: TENT_SPEC.recovery,
      // The playerless refund needs the entity or registry location.
      returns: world,
      remove: (id) => this.world.removeTent(id),
      showHitsLeft: (_id, player, left) =>
        this.world.showHitsLeft(player, left),
      refusal: (id) => (this.world.isOccupied(id) ? "occupied" : undefined),
      showRefusal: (player) => this.world.showOccupied(player),
      release: (id) => releaseTentBlocks(this.world, id),
    });
  }

  /** Returns whether the tent was taken down. */
  execute(cmd: TakeDownTentCommand): boolean {
    return this.takeBack.hit(cmd.tentId, cmd.tick, cmd.playerId) === "taken";
  }
}
