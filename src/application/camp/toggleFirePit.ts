import { canToggleFirePit, type FirePitId } from "../../domain/camp/firePit";
import type { PlayerId } from "../../domain/shared/ids";
import type { FirePitWorld } from "./ports/firePit";

export class ToggleFirePit {
  constructor(private readonly world: FirePitWorld) {}

  execute(
    id: FirePitId,
    player: PlayerId | undefined,
    holdsIgniter: boolean,
    slot: number,
  ): boolean {
    const lit = this.world.isLit(id);
    if (!canToggleFirePit(lit, holdsIgniter)) return false;
    this.world.setLit(id, !lit);
    if (!lit && player && !this.world.isCreative(player))
      this.world.wearFlintAndSteel(player, slot);
    return true;
  }
}
