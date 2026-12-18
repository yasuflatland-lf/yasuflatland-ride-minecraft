import { system, world } from "@minecraft/server";
import type { FirePitId } from "../../../domain/camp/firePit";
import { TickScopedMap } from "../../../domain/shared/tickScoped";
import { entityOfType } from "../../shared/entities";
import { FIRE_PIT_COVERED_PROPERTY, FIRE_PIT_TYPE } from "../identifiers";

export function firePitEntity(id: FirePitId) {
  return entityOfType(world, id, FIRE_PIT_TYPE);
}

// Entity.setProperty applies at the next tick, so reads need this tick's
// writes just as relayLight does in bedrockGasLanternWorld.ts.
export class FirePitCover {
  private readonly writes = new TickScopedMap<FirePitId, boolean>();

  constructor(private readonly now: () => number = () => system.currentTick) {}

  isCovered(id: FirePitId): boolean {
    const pit = firePitEntity(id);
    if (!pit) return false;
    return (
      this.writes.get(this.now(), id) ??
      pit.getProperty(FIRE_PIT_COVERED_PROPERTY) === true
    );
  }

  setCovered(id: FirePitId, covered: boolean): void {
    const pit = firePitEntity(id);
    if (!pit) return;
    pit.setProperty(FIRE_PIT_COVERED_PROPERTY, covered);
    this.writes.set(this.now(), id, covered);
  }
}
