import { decodeCampHost } from "./hostedKind";
import type { DutchOvenWorld } from "./ports/dutchOven";

export class UncoverEmptyFirePits {
  constructor(private readonly world: DutchOvenWorld) {}

  /** Clears the covered flag of every loaded Fire Pit no oven stands on. */
  execute(): void {
    const occupiedPits = new Set<string>();
    for (const oven of this.world.loadedOvens()) {
      const host = decodeCampHost(this.world.host(oven));
      if (host.kind === "spot" && host.hostType === "fire_pit")
        occupiedPits.add(host.id);
    }
    for (const pit of this.world.loadedFirePits()) {
      if (this.world.isCovered(pit) && !occupiedPits.has(pit))
        this.world.setCovered(pit, false);
    }
  }
}
