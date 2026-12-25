import type { DutchOvenId } from "../../domain/camp/dutchOven";
import {
  Debounces,
  LIGHT_SWITCH_COOLDOWN_TICKS,
} from "../../domain/shared/debounce";
import type { DutchOvenWorld } from "./ports/dutchOven";

export class ToggleDutchOvenLid {
  private readonly switches = new Debounces<DutchOvenId>(
    LIGHT_SWITCH_COOLDOWN_TICKS,
  );

  constructor(private readonly world: DutchOvenWorld) {}

  execute(id: DutchOvenId, tick: number): boolean {
    this.switches.forgetIdle(tick);
    const simmering = this.world.simmering(id);
    if (simmering === undefined || !this.switches.press(id, tick)) return false;
    this.world.setSimmering(id, !simmering);
    return true;
  }
}
