import { Debounces } from "../../../domain/shared/debounce";
import type { PlayerId } from "../../../domain/shared/ids";
import type { Ticks } from "../../../domain/shared/ticks";
import { consoleLogger } from "../consoleLogger";

export class FormGuard {
  private readonly active = new Map<PlayerId, number>();
  private readonly presses: Debounces<PlayerId>;
  private readonly label: string;

  constructor({ label, pressWindow }: { label: string; pressWindow: Ticks }) {
    this.label = label;
    this.presses = new Debounces(pressWindow);
  }

  tryOpen(playerId: PlayerId, tick: number): boolean {
    if (this.active.has(playerId)) return false;
    if (!this.presses.ready(playerId, tick)) return false;
    this.hold(playerId, tick);
    return true;
  }

  hold(playerId: PlayerId, tick: number): void {
    this.active.set(playerId, (this.active.get(playerId) ?? 0) + 1);
    this.presses.record(playerId, tick);
  }

  close(playerId: PlayerId): void {
    const count = this.active.get(playerId) ?? 0;
    if (count <= 1) this.active.delete(playerId);
    else this.active.set(playerId, count - 1);
  }

  forget(playerId: PlayerId): void {
    this.presses.forget(playerId);
  }

  async run(playerId: PlayerId, flow: () => Promise<unknown>): Promise<void> {
    try {
      await flow();
    } catch (error) {
      consoleLogger.warn(`${this.label} flow failed: ${error}`);
    } finally {
      this.close(playerId);
    }
  }
}
