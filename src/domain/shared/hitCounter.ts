import type { PlayerId } from "./ids";
import { type Ticks, ticks } from "./ticks";

export interface HitCounter {
  readonly count: number;
  readonly lastTick: number;
}

/**
 * On each target, `perPlayer` gives each player an independent count and reset
 * window. With `perTarget`, everyone shares one run.
 */
export type HitScope = "perPlayer" | "perTarget";

export interface HitRule {
  readonly scope: HitScope;
  /** Consecutive hits required, as an integer of at least one. */
  readonly hits: number;
  /** A gap longer than this starts the count again. */
  readonly resetTicks: Ticks;
}

/** Validates the hit count and freezes the rule. */
export function hitRule(
  hits: number,
  resetTicks: Ticks,
  scope: HitScope,
): HitRule {
  if (!Number.isInteger(hits) || hits < 1)
    throw new RangeError(`Hits must be a positive integer, got ${hits}`);
  return Object.freeze({ hits, resetTicks, scope });
}

/**
 * Vehicles and gear currently share the hit count and reset window defined here.
 * `SPEC.takeBack` and `GEAR_RECOVERY` stay separate so they can diverge.
 */
export const TAKE_BACK_PACE = Object.freeze({
  hits: 3,
  resetTicks: ticks(100),
});

/** Take-back rule for camp and resort gear (ADRs 0122, 0131, 0200, 0240). */
export const GEAR_RECOVERY: HitRule = hitRule(
  TAKE_BACK_PACE.hits,
  TAKE_BACK_PACE.resetTicks,
  "perTarget",
);

export const EMPTY_COUNTER: HitCounter = Object.freeze({
  count: 0,
  lastTick: Number.NEGATIVE_INFINITY,
});

function isStale(counter: HitCounter, tick: number, rule: HitRule): boolean {
  return tick - counter.lastTick > rule.resetTicks;
}

export function registerHit(
  counter: HitCounter,
  tick: number,
  occupied: boolean,
  rule: HitRule,
): { counter: HitCounter; broken: boolean } {
  if (occupied) return { counter, broken: false };
  const count = (isStale(counter, tick, rule) ? 0 : counter.count) + 1;
  if (count >= rule.hits) {
    return { counter: EMPTY_COUNTER, broken: true };
  }
  return { counter: { count, lastTick: tick }, broken: false };
}

export class HitCounters<Target> {
  private readonly counters = new Map<
    Target,
    Map<PlayerId | undefined, HitCounter>
  >();

  constructor(private readonly rule: HitRule) {}

  /**
   * Under `perPlayer`, an undefined player counts as a distinct hitter.
   * A break drops only the counter that broke. After a break, `hitsLeft`
   * describes the next run.
   */
  hit(
    target: Target,
    player: PlayerId | undefined,
    tick: number,
  ): { broken: boolean; hitsLeft: number } {
    const hitter = this.rule.scope === "perPlayer" ? player : undefined;
    const runs =
      this.counters.get(target) ?? new Map<PlayerId | undefined, HitCounter>();
    const { broken, counter } = registerHit(
      runs.get(hitter) ?? EMPTY_COUNTER,
      tick,
      false,
      this.rule,
    );
    if (broken) {
      runs.delete(hitter);
      if (runs.size === 0) this.counters.delete(target);
    } else {
      runs.set(hitter, counter);
      this.counters.set(target, runs);
    }
    return { broken, hitsLeft: this.rule.hits - counter.count };
  }

  /**
   * Dropping a counter past its reset window changes no later result and
   * keeps keys hit only once from piling up.
   */
  forgetStale(tick: number): void {
    for (const [target, runs] of this.counters) {
      for (const [hitter, counter] of runs)
        if (isStale(counter, tick, this.rule)) runs.delete(hitter);
      if (runs.size === 0) this.counters.delete(target);
    }
  }
}
