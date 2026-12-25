import { TapToggle } from "./tapToggle";
import type { Ticks } from "./ticks";
import { clamp } from "./vec";

export class Swing {
  private readonly taps: TapToggle;

  private constructor(
    private readonly steps: Ticks,
    private step: number,
    private target: boolean,
  ) {
    this.taps = new TapToggle(steps);
  }

  static restore(steps: Ticks, saved: unknown, target?: boolean): Swing {
    const step =
      typeof saved === "number" && Number.isFinite(saved)
        ? clamp(Math.round(saved * steps), 0, steps)
        : 0;
    return new Swing(steps, step, target ?? step * 2 >= steps);
  }

  get isOpen(): boolean {
    return this.target;
  }

  get progress(): number {
    return this.step / this.steps;
  }

  get shown(): boolean {
    return this.step > 0;
  }

  withinWindow(tick: number): boolean {
    return this.taps.withinWindow(tick);
  }

  /** An action can consume the tap without changing the target (ADR 0121). */
  tap(tick: number): boolean {
    return this.taps.tryToggle(tick);
  }

  flip(): void {
    this.target = !this.target;
  }

  toggle(tick: number): boolean {
    if (!this.tap(tick)) return false;
    this.flip();
    return true;
  }

  advance(): number {
    this.step += Math.sign((this.isOpen ? this.steps : 0) - this.step);
    return this.progress;
  }

  shut(): void {
    this.target = false;
    this.step = 0;
  }
}
