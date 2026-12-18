// Each tent flap's target, swing, and tap window, one flap at a time (ADR 0132).
import { Swing } from "../shared/swing";
import { SyncedValue } from "../shared/syncedValue";
import { TENT_SPEC } from "./spec";
import type { FlapId } from "./tent";

/** Every flap, in the order its property is sent. */
export const FLAP_IDS: readonly FlapId[] = [
  "front",
  "left",
  "right",
  "bedroom",
];

export function isFlapId(v: unknown): v is FlapId {
  return (FLAP_IDS as readonly unknown[]).includes(v);
}

/** One flap's swing to send to the tent entity: 0 closed, 1 open. */
interface FlapSwing {
  readonly flap: FlapId;
  readonly open: number;
}

const STEPS = TENT_SPEC.flapSwingTicks;

interface Flap {
  readonly swing: Swing;
  readonly sent: SyncedValue<number>;
}

/** The four flaps of one tent. Each has its own target, swing step, tap window, and synced value. */
export class TentFlaps {
  private readonly flaps: Readonly<Record<FlapId, Flap>>;

  /** `restored(flap)` is the flap's saved float property, or undefined. */
  constructor(restored: (flap: FlapId) => unknown) {
    this.flaps = Object.fromEntries(
      FLAP_IDS.map((id) => [
        id,
        {
          swing: Swing.restore(STEPS, restored(id)),
          sent: new SyncedValue<number>(),
        },
      ]),
    ) as Record<FlapId, Flap>;
  }

  isOpen(flap: FlapId): boolean {
    return this.flaps[flap].swing.isOpen;
  }

  /** The flaps whose target is open. The laid blocks follow this, not the swing. */
  open(): ReadonlySet<FlapId> {
    return new Set(FLAP_IDS.filter((id) => this.isOpen(id)));
  }

  /** Whether a tap at `tick` is within the window of this flap's last toggle. */
  withinWindow(flap: FlapId, tick: number): boolean {
    return this.flaps[flap].swing.withinWindow(tick);
  }

  /** Flips this flap's target unless the tap is within its window. True when it flipped. */
  toggle(flap: FlapId, tick: number): boolean {
    return this.flaps[flap].swing.toggle(tick);
  }

  /** Moves every flap one step toward its target, in FLAP_IDS order. Returns only the values that changed since the last send. */
  swing(): FlapSwing[] {
    const changed: FlapSwing[] = [];
    for (const id of FLAP_IDS) {
      const f = this.flaps[id];
      const open = f.sent.next(f.swing.advance());
      if (open !== undefined) changed.push({ flap: id, open });
    }
    return changed;
  }

  /** After a failed send, makes the next swing() resend every flap (ADR 0127). */
  resync(): void {
    for (const id of FLAP_IDS) this.flaps[id].sent.resync();
  }
}
