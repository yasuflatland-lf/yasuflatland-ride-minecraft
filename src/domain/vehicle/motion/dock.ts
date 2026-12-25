import { ticks } from "../../shared/ticks";
import { forward } from "../../shared/vec";
import type { ClearCell, Dock } from "../dock/dock";
import type { HoldPose } from "../dock/floor";
import type { DriveStep, EngineCommand, TickContext } from "../drive";
import type { RawInput } from "../driveInput";
import { DRIVER_SEAT } from "../seats";
import { DockedResend, dockCommands, undockCommands } from "./dockEntity";

export const DOCK = Object.freeze({
  /** ADR 0063: require 20 consecutive stopped ticks (1 second). */
  ticks: ticks(20),
  /** ADR 0063: stick movement above 0.1 requests departure. */
  stick: 0.1,
});

class StillTimer {
  private count = 0;

  tick(still: boolean): boolean {
    this.count = still ? Math.min(this.count + 1, DOCK.ticks) : 0;
    return this.count >= DOCK.ticks;
  }

  reset(): void {
    this.count = 0;
  }
}

export class Hold {
  private pose: HoldPose | undefined;
  private heldAtStart = false;
  private readonly still = new StillTimer();
  private readonly resend = new DockedResend();

  constructor(private restored: boolean) {}

  get held(): HoldPose | undefined {
    return this.pose;
  }

  private get wasHeld(): boolean {
    return this.heldAtStart;
  }

  get restoring(): boolean {
    return this.restored;
  }

  beginStep(): void {
    // The restored entity already counts as held even if it departs on this step.
    this.heldAtStart = this.pose !== undefined || this.restored;
  }

  adopt(pose: HoldPose): void {
    this.pose = pose;
    this.restored = false;
  }

  observe(still: boolean): boolean {
    return this.still.tick(still);
  }

  enter(pose: HoldPose): EngineCommand[] {
    this.pose = pose;
    this.still.reset();
    return dockCommands();
  }

  leave(): EngineCommand[] {
    this.pose = undefined;
    this.restored = false;
    this.still.reset();
    return undockCommands();
  }

  resync(): void {
    this.resend.resync();
  }

  resendCommand(): EngineCommand | undefined {
    return this.resend.next(this.wasHeld, this.pose !== undefined);
  }
}

export function pushesStick(input: RawInput | undefined): boolean {
  return (
    input !== undefined &&
    Math.max(Math.abs(input.moveX), Math.abs(input.moveY)) > DOCK.stick
  );
}

/** What a kind adds to its held step; both are computed by the kind, which owns their side effects. */
interface HeldStepExtras {
  readonly commands?: readonly EngineCommand[];
  /** Present only for a kind that clears blocks while held; the key is left out otherwise. */
  readonly clear?: readonly ClearCell[];
}

/**
 * A held vehicle stays put facing its hold yaw, and the first deck seat's
 * stick boards the deck riders (ADR 0063, 0068).
 */
export function heldStep(
  dock: Dock,
  yaw: number,
  deckSeatInputs: TickContext["deckSeatInputs"],
  extras: HeldStepExtras = {},
): DriveStep {
  const step: DriveStep = {
    dock,
    boardDeckRiders: pushesStick(deckSeatInputs[DRIVER_SEAT]),
    impulse: { x: 0, y: 0, z: 0 },
    forward: forward(yaw),
    commands: extras.commands ?? [],
    riders: { thirdPerson: false, underwater: false },
  };
  return extras.clear === undefined ? step : { ...step, clear: extras.clear };
}
