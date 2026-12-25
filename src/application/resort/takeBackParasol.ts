import type { ParasolId } from "../../domain/resort/ids";
import { PARASOL_SPEC } from "../../domain/resort/spec";
import type { PlayerId } from "../../domain/shared/ids";
import { gearTakeBack } from "../shared/gearTakeBack";
import type { ParasolTakeBackWorld } from "./ports/parasolWorld";

export class TakeBackParasol {
  private readonly takeBack;

  constructor(private readonly world: ParasolTakeBackWorld) {
    this.takeBack = gearTakeBack<ParasolId, PlayerId>({
      rule: PARASOL_SPEC.recovery,
      returns: world,
      remove: (id) => this.world.remove(id),
      showHitsLeft: (_id, player, left) =>
        this.world.showHitsLeft(player, left),
      showTaken: (player) => this.world.showTaken(player),
      release: (id) => this.world.clearCeiling(id),
    });
  }

  execute(cmd: { id: ParasolId; player: PlayerId; tick: number }): void {
    this.takeBack.hit(cmd.id, cmd.tick, cmd.player);
  }
}
