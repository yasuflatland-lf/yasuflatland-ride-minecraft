import { Debounce } from "../../../shared/debounce";
import type { Swing } from "../../../shared/swing";
import type { Vec3 } from "../../../shared/vec";
import type { HoldPose } from "../../dock/floor";
import type { EngineCommand } from "../../drive";
import type { RestoredOf } from "../../entityContract";
import { SPEC } from "../../spec";
import { SyncedCommands } from "../../syncedCommands";
import { restoreDoorSwing } from "./doorSwing";
import {
  type CAMPER_ENTITY,
  ceilingLightsCommand,
  doorCommand,
  SWITCH_CLICK,
  showerCommand,
  showerDoorCommand,
} from "./entity";
import { inShowerToilet } from "./roomCells";
import { CAMPER_SPEC } from "./spec";

interface FixtureValues {
  doorProgress?: number;
  showerDoorProgress?: number;
  showerRunning?: boolean;
  ceilingLights?: boolean;
}

export class CamperFixtures {
  private showerTicks = 0;
  private readonly ceilingLightSwitch = new Debounce(
    SPEC.headlightSwitchCooldown,
  );
  private readonly synced = new SyncedCommands<FixtureValues>()
    .add((v) => v.doorProgress, doorCommand)
    .add((v) => v.showerDoorProgress, showerDoorCommand)
    .add((v) => v.showerRunning, showerCommand)
    .add((v) => v.ceilingLights, ceilingLightsCommand);
  private clickPending = false;

  private constructor(
    private readonly entry: Swing,
    private readonly shower: Swing,
    private lightsOn: boolean,
  ) {}

  static restore(
    restored: RestoredOf<typeof CAMPER_ENTITY>,
    parked: boolean,
    savedDoorOpen: unknown,
  ): CamperFixtures {
    return new CamperFixtures(
      restoreDoorSwing(
        restored.door,
        parked,
        typeof savedDoorOpen === "boolean" ? savedDoorOpen : undefined,
      ),
      restoreDoorSwing(restored.shower_door, parked),
      parked && restored.ceiling_lights === true,
    );
  }

  get doorOpen(): boolean {
    return this.entry.isOpen;
  }

  get showerDoorOpen(): boolean {
    return this.shower.isOpen;
  }

  get ceilingLightsOn(): boolean {
    return this.lightsOn;
  }

  useDockDoor(tick: number): boolean {
    return this.entry.toggle(tick);
  }

  private runShower(): boolean {
    this.showerTicks = CAMPER_SPEC.showerTicks;
    return true;
  }

  /**
   * An open door, or one that moved within a swing, takes the press, so the door closes
   * from either side and an echo cannot start the shower (ADR 0105, 0118). A shut door
   * opens from outside; from inside, the press runs the shower (ADR 0098).
   */
  pressShowerToilet(pose: HoldPose, feet: Vec3, tick: number): boolean {
    const doorTakesIt =
      this.shower.isOpen ||
      this.shower.withinWindow(tick) ||
      !inShowerToilet(pose, feet);
    return doorTakesIt ? this.shower.toggle(tick) : this.runShower();
  }

  /** Even an unreachable use restarts the idle time of a held switch (ADR 0024, 0115). */
  trySwitchCeilingLights(tick: number, reachable: boolean): boolean {
    if (!this.ceilingLightSwitch.press(tick) || !reachable) return false;
    this.lightsOn = !this.lightsOn;
    this.clickPending = true;
    return true;
  }

  doorCommands(): EngineCommand[] {
    return this.synced.next({ doorProgress: this.entry.advance() });
  }

  showerCommands(): EngineCommand[] {
    const commands = this.synced.next({
      showerDoorProgress: this.shower.advance(),
      showerRunning: this.showerTicks > 0,
    });
    this.showerTicks = Math.max(this.showerTicks - 1, 0);
    return commands;
  }

  ceilingLightCommands(): EngineCommand[] {
    const commands = this.synced.next({ ceilingLights: this.lightsOn });
    if (this.clickPending) commands.push(SWITCH_CLICK);
    this.clickPending = false;
    return commands;
  }

  shutForDeparture(): void {
    this.entry.shut();
    this.shower.shut();
    this.showerTicks = 0;
    // The next park starts dark (ADR 0115).
    this.lightsOn = false;
    this.clickPending = false;
  }

  resync(): void {
    this.synced.resync();
  }
}
