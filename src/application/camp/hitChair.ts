// Use case: a hit on a chair; the third in a row while nobody sits folds it back into its item (ADR 0122).
import type { ChairId, ChairKindId } from "../../domain/camp/chair";
import { CHAIR_SPEC } from "../../domain/camp/spec";
import type { PlayerId } from "../../domain/shared/ids";
import { gearTakeBack } from "../shared/gearTakeBack";
import type { ChairWorld } from "./ports/chair";

interface HitChairCommand {
  kind: ChairKindId;
  chairId: ChairId;
  tick: number;
  /** The player who hit, who is told how many hits are left; none for a test event. */
  playerId?: PlayerId;
}

export class HitChair {
  private readonly takeBack;

  constructor(private readonly world: ChairWorld) {
    this.takeBack = gearTakeBack<
      Pick<HitChairCommand, "kind" | "chairId">,
      PlayerId | undefined,
      "occupied"
    >({
      rule: CHAIR_SPEC.recovery,
      returns: {
        itemReturnOf: ({ chairId }, player) =>
          this.world.itemReturnOf(chairId, player),
        returnItem: (itemReturn) => this.world.returnItem(itemReturn),
      },
      remove: ({ chairId }) => this.world.removeChair(chairId),
      showHitsLeft: ({ kind }, player, left) =>
        this.world.showHitsLeft(kind, player, left),
      key: ({ chairId }) => chairId,
      refusal: ({ chairId }) =>
        this.world.isOccupied(chairId) ? "occupied" : undefined,
    });
  }

  /** Returns whether the chair was taken back. */
  execute(cmd: HitChairCommand): boolean {
    return this.takeBack.hit(cmd, cmd.tick, cmd.playerId) === "taken";
  }
}
