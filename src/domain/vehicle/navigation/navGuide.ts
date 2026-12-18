import { Debounces } from "../../shared/debounce";
import type { PlayerId } from "../../shared/ids";
import type { InputControls } from "../controls";
import { SPEC } from "../spec";

export const NAV_GUIDES: Readonly<
  Record<InputControls, "nav_open_touch" | "nav_open_mouse" | "nav_open_other">
> = {
  touch: "nav_open_touch",
  mouse: "nav_open_mouse",
  other: "nav_open_other",
};

export type NavGuideTrigger = "select" | "tap";

export class NavGuideThrottle {
  private readonly cooldowns = new Debounces<PlayerId>(SPEC.navGuideInterval);

  allow(playerId: PlayerId, tick: number, trigger: NavGuideTrigger): boolean {
    this.cooldowns.forgetIdle(tick);
    if (trigger === "tap" && !this.cooldowns.ready(playerId, tick))
      return false;
    this.cooldowns.record(playerId, tick);
    return true;
  }
}
