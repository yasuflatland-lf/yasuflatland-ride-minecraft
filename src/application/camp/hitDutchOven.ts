import type { DutchOvenId } from "../../domain/camp/dutchOven";
import { asFirePitId } from "../../domain/camp/firePit";
import { DUTCH_OVEN_SPEC } from "../../domain/camp/spec";
import type { PlayerId } from "../../domain/shared/ids";
import { gearTakeBack } from "../shared/gearTakeBack";
import { decodeCampHost } from "./hostedKind";
import type { DutchOvenWorld } from "./ports/dutchOven";

export class HitDutchOven {
  private readonly takeBack;

  constructor(private readonly world: DutchOvenWorld) {
    this.takeBack = gearTakeBack<DutchOvenId>({
      rule: DUTCH_OVEN_SPEC.recovery,
      returns: world,
      remove: (id) => this.world.removeDutchOven(id),
      showHitsLeft: (_id, player, left) =>
        this.world.showHitsLeft(player, left),
      release: (id) => {
        const host = decodeCampHost(this.world.host(id));
        if (
          host.kind === "spot" &&
          host.hostType === "fire_pit" &&
          this.world.hostExists(host.id)
        )
          this.world.setCovered(asFirePitId(host.id), false);
      },
    });
  }

  execute(
    id: DutchOvenId,
    player: PlayerId | undefined,
    tick: number,
  ): boolean {
    return this.takeBack.hit(id, tick, player) === "taken";
  }
}
