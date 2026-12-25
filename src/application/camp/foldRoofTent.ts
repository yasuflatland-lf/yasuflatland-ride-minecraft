import type { RoofTentId } from "../../domain/camp/ids";
import { ROOF_TENT_SPEC } from "../../domain/camp/spec";
import type { PlayerId } from "../../domain/shared/ids";
import { gearTakeBack } from "../shared/gearTakeBack";
import type { RoofTentWorld } from "./ports/roofTent";

export class FoldRoofTent {
  private readonly takeBack;

  constructor(private readonly world: RoofTentWorld) {
    this.takeBack = gearTakeBack<RoofTentId>({
      rule: ROOF_TENT_SPEC.recovery,
      returns: world,
      remove: (id) => this.world.remove(id),
      showHitsLeft: (_id, player, left) =>
        this.world.showHitsLeft(player, left),
    });
  }

  execute(cmd: {
    tentId: RoofTentId;
    tick: number;
    playerId?: PlayerId;
  }): boolean {
    return this.takeBack.hit(cmd.tentId, cmd.tick, cmd.playerId) === "taken";
  }
}
