import { canFoldFirePit, type FirePitId } from "../../domain/camp/firePit";
import { FIRE_PIT_SPEC } from "../../domain/camp/spec";
import type { PlayerId } from "../../domain/shared/ids";
import { gearTakeBack } from "../shared/gearTakeBack";
import type { FirePitWorld } from "./ports/firePit";

export class HitFirePit {
  private readonly takeBack;

  constructor(private readonly world: FirePitWorld) {
    this.takeBack = gearTakeBack<FirePitId, PlayerId | undefined, "covered">({
      rule: FIRE_PIT_SPEC.recovery,
      returns: world,
      remove: (id) => this.world.removeFirePit(id),
      showHitsLeft: (_id, player, left) =>
        this.world.showHitsLeft(player, left),
      refusal: (id) =>
        canFoldFirePit(this.world.isCovered(id)) ? undefined : "covered",
      showRefusal: (player) => this.world.showCoveredHint(player),
    });
  }

  execute(id: FirePitId, player: PlayerId | undefined, tick: number): boolean {
    return this.takeBack.hit(id, tick, player) === "taken";
  }
}
