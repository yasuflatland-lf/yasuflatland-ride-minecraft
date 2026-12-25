import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  HitCounters,
  type HitRule,
  hitRule,
} from "../../../src/domain/shared/hitCounter";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { ticks } from "../../../src/domain/shared/ticks";

const scopes = fc.constantFrom("perPlayer" as const, "perTarget" as const);

describe("hitRule", () => {
  it("preserves valid inputs in a frozen rule", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 1, max: Number.MAX_SAFE_INTEGER }),
        fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }).map(ticks),
        scopes,
        (hits, resetTicks, scope) => {
          const rule = hitRule(hits, resetTicks, scope);
          expect(rule).toEqual({ hits, resetTicks, scope, minBySamePlayer: 1 });
          expect(Object.isFrozen(rule)).toBe(true);
        },
      ),
    );
  });

  it("accepts only integer minimums from one through the hit count", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100 }),
        fc.integer({ min: 1, max: 100 }),
        scopes,
        (hits, value, scope) => {
          const valid = Math.min(hits, value);
          expect(hitRule(hits, ticks(10), scope, valid).minBySamePlayer).toBe(
            valid,
          );
          for (const invalid of [1 - value, hits + value, valid - 0.5, NaN]) {
            expect(() => hitRule(hits, ticks(10), scope, invalid)).toThrow(
              RangeError,
            );
          }
        },
      ),
    );
  });

  it("rejects hit counts below one or that are not integers", async () => {
    await fc.assert(
      fc.property(
        fc.oneof(
          fc.integer({ max: 0 }),
          fc.double().filter((hits) => !Number.isInteger(hits)),
          fc.constantFrom(
            Number.NaN,
            Number.NEGATIVE_INFINITY,
            Number.POSITIVE_INFINITY,
          ),
        ),
        fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }).map(ticks),
        scopes,
        (hits, resetTicks, scope) => {
          expect(() => hitRule(hits, resetTicks, scope)).toThrow(RangeError);
        },
      ),
    );
  });
});

const rules = fc
  .record({
    scope: scopes,
    hits: fc.integer({ min: 1, max: 5 }),
    resetTicks: fc.integer({ min: 1, max: 200 }).map(ticks),
  })
  .chain((rule) =>
    fc.integer({ min: 1, max: rule.hits }).map((minBySamePlayer) => ({
      ...rule,
      minBySamePlayer,
    })),
  );

const gapFor = (rule: HitRule) =>
  fc.oneof(
    fc.constantFrom(0, rule.resetTicks, rule.resetTicks + 1),
    fc.integer({ min: 0, max: rule.resetTicks * 2 }),
  );

const players = [asPlayerId("a"), asPlayerId("b"), undefined] as const;

const sequences = rules.chain((rule) =>
  fc.tuple(
    fc.constant(rule),
    fc.array(
      fc.record({
        target: fc.integer({ min: 0, max: 2 }),
        player: fc.constantFrom(...players),
        gap: fc.oneof(fc.constant(0), gapFor(rule)),
        repeat: fc.integer({ min: 1, max: rule.hits + 1 }),
        clean: fc.boolean(),
      }),
      { minLength: 12, maxLength: 35 },
    ),
  ),
);

describe("HitCounters", () => {
  it("never breaks when every hit comes after more than the reset window", async () => {
    await fc.assert(
      fc.property(
        rules.filter((rule) => rule.hits > 1),
        fc.integer({ min: 1, max: 20 }),
        (rule, n) => {
          const counters = new HitCounters<number>(rule);
          for (let i = 0; i < n; i++) {
            const result = counters.hit(
              0,
              players[0],
              i * (rule.resetTicks + 1),
            );
            expect(result).toEqual({ broken: false, hitsLeft: rule.hits - 1 });
          }
        },
      ),
    );
  });

  it("counters follow an independent reference model in both scopes", async () => {
    await fc.assert(
      fc.property(sequences, ([rule, steps]) => {
        const model = new Map<
          string,
          { hitters: (typeof players)[number][]; last: number }
        >();
        const counters = new HitCounters<number>(rule);
        let tick = 0;
        for (const { target, player, gap, repeat, clean } of steps) {
          tick += gap;
          if (clean) counters.forgetStale(tick);
          const key =
            rule.scope === "perTarget"
              ? String(target)
              : JSON.stringify([target, player]);
          for (let i = 0; i < repeat; i++) {
            const previous = model.get(key);
            const hitters =
              previous && tick <= previous.last + rule.resetTicks
                ? previous.hitters
                : [];
            hitters.push(player);
            const largest = Math.max(
              ...players.map((p) => hitters.filter((h) => h === p).length),
            );
            const broken =
              hitters.length >= rule.hits && largest >= rule.minBySamePlayer;
            if (broken) model.delete(key);
            else model.set(key, { hitters, last: tick });
            expect(counters.hit(target, player, tick)).toEqual({
              broken,
              hitsLeft: broken
                ? rule.hits
                : Math.max(1, rule.hits - hitters.length),
            });
          }
        }
      }),
    );
  });

  it("matches the original count-only rule with an explicit or default minimum of one", async () => {
    await fc.assert(
      fc.property(sequences, ([{ hits, resetTicks, scope }, steps]) => {
        const explicit = new HitCounters<number>(
          hitRule(hits, resetTicks, scope, 1),
        );
        const implicit = new HitCounters<number>(
          hitRule(hits, resetTicks, scope),
        );
        const runs = new Map<string, { last: number; progress: number }>();
        let tick = 0;
        for (const { target, player, gap, repeat, clean } of steps) {
          tick += gap;
          if (clean) {
            explicit.forgetStale(tick);
            implicit.forgetStale(tick);
          }
          const key = JSON.stringify([
            target,
            scope === "perPlayer" ? player : undefined,
          ]);
          for (let i = 0; i < repeat; i++) {
            const previous = runs.get(key);
            const count =
              previous && tick - previous.last <= resetTicks
                ? previous.progress + 1
                : 1;
            const progress = count % hits;
            runs.set(key, { last: tick, progress });
            const result = explicit.hit(target, player, tick);
            expect(result).toEqual(implicit.hit(target, player, tick));
            expect(result).toEqual({
              broken: progress === 0,
              hitsLeft: hits - progress,
            });
          }
        }
      }),
    );
  });

  it("never breaks or reports zero hits left for distinct hitters when a repeat is required", async () => {
    await fc.assert(
      fc.property(
        rules.filter((rule) => rule.minBySamePlayer >= 2),
        fc.array(fc.integer({ min: 0, max: 10 }), {
          minLength: 6,
          maxLength: 100,
        }),
        (rule, gaps) => {
          const counters = new HitCounters<number>({
            ...rule,
            scope: "perTarget",
            resetTicks: ticks(10),
          });
          let tick = 0;
          for (const [i, gap] of gaps.entries()) {
            tick += gap;
            const result = counters.hit(0, asPlayerId(String(i)), tick);
            expect(result.broken).toBe(false);
            expect(result.hitsLeft).toBeGreaterThanOrEqual(1);
          }
        },
      ),
    );
  });

  it("ignores other hitters per player and ignores hitter identity per target with a minimum of one", async () => {
    await fc.assert(
      fc.property(sequences, ([rule, steps]) => {
        const personal = { ...rule, scope: "perPlayer" as const };
        const shared = {
          ...rule,
          scope: "perTarget" as const,
          minBySamePlayer: 1,
        };
        const mixed = new HitCounters<number>(personal);
        const isolated = new Map(
          players.map((p) => [p, new HitCounters<number>(personal)]),
        );
        const together = new HitCounters<number>(shared);
        const single = new HitCounters<number>(shared);
        let tick = 0;
        for (const { target, player, gap, repeat } of steps) {
          tick += gap;
          for (let i = 0; i < repeat; i++) {
            expect(mixed.hit(target, player, tick)).toEqual(
              isolated.get(player)?.hit(target, player, tick),
            );
            expect(together.hit(target, player, tick)).toEqual(
              single.hit(target, players[0], tick),
            );
          }
        }
      }),
    );
  });
});
