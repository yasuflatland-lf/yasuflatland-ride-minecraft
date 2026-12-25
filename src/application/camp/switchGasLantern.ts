import type { GasLanternId } from "../../domain/camp/gasLantern";
import {
  Debounces,
  LIGHT_SWITCH_COOLDOWN_TICKS,
} from "../../domain/shared/debounce";
import type { GasLanternWorld } from "./ports/gasLantern";

export class SwitchGasLantern {
  private readonly switches = new Debounces<GasLanternId>(
    LIGHT_SWITCH_COOLDOWN_TICKS,
  );

  constructor(private readonly world: GasLanternWorld) {}

  execute(id: GasLanternId, tick: number): boolean {
    this.switches.forgetIdle(tick);
    const lit = this.world.isLit(id);
    if (lit === undefined || !this.switches.press(id, tick)) return false;
    this.world.setLit(id, !lit);
    this.world.relayLight(id, !lit);
    return true;
  }
}
