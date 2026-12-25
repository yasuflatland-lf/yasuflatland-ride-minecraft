import type { PlayerId } from "./ids";
import { type Ticks, ticks } from "./ticks";

interface HitCounter {
  readonly count: number;
  readonly lastTick: number;
  readonly byPlayer: ReadonlyMap<PlayerId | undefined, number>;
}

/**
 * On each target, `perPlayer` gives each player an independent count and reset
 * window. With `perTarget`, everyone shares one run.
 */
export type HitScope = "perPlayer" | "perTarget";

export interface HitRule {
  readonly scope: HitScope;
  /** Length of the shortest run that can break the target, as a positive integer. */
  readonly hits: number;
  /** At least one hitter must land this many hits in the current run before the target can break. */
  readonly minBySamePlayer: number;
  /** A gap longer than this starts the count again. */
  readonly resetTicks: Ticks;
}

/** Validates `hits` and `minBySamePlayer` and freezes the rule. */
export function hitRule(
  hits: number,
  resetTicks: Ticks,
  scope: HitScope,
  minBySamePlayer: number = 1,
): HitRule {
  if (!Number.isInteger(hits) || hits < 1)
    throw new RangeError(`Hits must be a positive integer, got ${hits}`);
  if (
    !Number.isInteger(minBySamePlayer) ||
    minBySamePlayer < 1 ||
    minBySamePlayer > hits
  )
    throw new RangeError(
      `Hits by one player must be an integer from 1 to ${hits}, got ${minBySamePlayer}`,
    );
  return Object.freeze({ hits, resetTicks, scope, minBySamePlayer });
}

/**
 * Vehicles and gear currently share the hit count and reset window defined here.
 * `SPEC.takeBack` and `GEAR_RECOVERY` stay separate so they can diverge.
 */
export const TAKE_BACK_PACE = Object.freeze({
  hits: 3,
  resetTicks: ticks(100),
});

/** Camp and resort gear require three hits by the same player (ADRs 0122, 0131, 0200, 0240). */
export const GEAR_RECOVERY: HitRule = hitRule(
  TAKE_BACK_PACE.hits,
  TAKE_BACK_PACE.resetTicks,
  "perPlayer",
);

const EMPTY_COUNTER: HitCounter = Object.freeze({
  count: 0,
  lastTick: Number.NEGATIVE_INFINITY,
  byPlayer: new Map(),
});

function isStale(counter: HitCounter, tick: number, rule: HitRule): boolean {
  return tick - counter.lastTick > rule.resetTicks;
}

function registerHit(
  counter: HitCounter,
  player: PlayerId | undefined,
  tick: number,
  rule: HitRule,
): { counter: HitCounter; broken: boolean } {
  const run = isStale(counter, tick, rule) ? EMPTY_COUNTER : counter;
  const count = run.count + 1;
  const byPlayer = new Map(run.byPlayer);
  byPlayer.set(player, (byPlayer.get(player) ?? 0) + 1);
  if (
    count >= rule.hits &&
    [...byPlayer.values()].some((hits) => hits >= rule.minBySamePlayer)
  ) {
    return { counter: EMPTY_COUNTER, broken: true };
  }
  return { counter: { count, lastTick: tick, byPlayer }, broken: false };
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
      player,
      tick,
      this.rule,
    );
    if (broken) {
      runs.delete(hitter);
      if (runs.size === 0) this.counters.delete(target);
    } else {
      runs.set(hitter, counter);
      this.counters.set(target, runs);
    }
    return { broken, hitsLeft: Math.max(1, this.rule.hits - counter.count) };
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
