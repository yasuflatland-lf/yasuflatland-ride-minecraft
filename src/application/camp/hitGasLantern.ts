import type { GasLanternId } from "../../domain/camp/gasLantern";
import { GAS_LANTERN_SPEC } from "../../domain/camp/spec";
import type { PlayerId } from "../../domain/shared/ids";
import { gearTakeBack } from "../shared/gearTakeBack";
import type { GasLanternWorld } from "./ports/gasLantern";

export class HitGasLantern {
  private readonly takeBack;

  constructor(private readonly world: GasLanternWorld) {
    this.takeBack = gearTakeBack<GasLanternId>({
      rule: GAS_LANTERN_SPEC.recovery,
      returns: world,
      remove: (id) => this.world.removeGasLantern(id),
      showHitsLeft: (_id, player, left) =>
        this.world.showHitsLeft(player, left),
      release: (id) => this.world.clearLight(id),
    });
  }

  execute(
    id: GasLanternId,
    player: PlayerId | undefined,
    tick: number,
  ): boolean {
    return this.takeBack.hit(id, tick, player) === "taken";
  }
}
