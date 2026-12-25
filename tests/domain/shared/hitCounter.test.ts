import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  EMPTY_COUNTER,
  type HitCounter,
  HitCounters,
  type HitRule,
  hitRule,
  registerHit,
  TAKE_BACK_PACE,
} from "../../../src/domain/shared/hitCounter";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { ticks } from "../../../src/domain/shared/ticks";

const scopes = fc.constantFrom("perPlayer" as const, "perTarget" as const);
const VEHICLE_RULE: HitRule = { ...TAKE_BACK_PACE, scope: "perPlayer" };

describe("hitRule", () => {
  it("preserves valid inputs in a frozen rule", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 1, max: Number.MAX_SAFE_INTEGER }),
        fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }).map(ticks),
        scopes,
        (hits, resetTicks, scope) => {
          const rule = hitRule(hits, resetTicks, scope);
          expect(rule).toEqual({ hits, resetTicks, scope });
          expect(Object.isFrozen(rule)).toBe(true);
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

const rules = fc.record({
  scope: scopes,
  hits: fc.integer({ min: 1, max: 5 }),
  resetTicks: fc.integer({ min: 1, max: 200 }).map(ticks),
});

const gapFor = (rule: HitRule) =>
  fc.oneof(
    fc.constantFrom(0, rule.resetTicks, rule.resetTicks + 1),
    fc.integer({ min: 0, max: rule.resetTicks * 2 }),
  );

const hitsFor = (rule: HitRule) =>
  fc.array(fc.record({ gap: gapFor(rule), occupied: fc.boolean() }), {
    maxLength: 60,
  });

describe("registerHit (ADR 0008, 0122)", () => {
  it("ignores occupied hits and breaks exactly on the n-th free hit within the reset window", async () => {
    await fc.assert(
      fc.property(
        fc
          .oneof(fc.constant(VEHICLE_RULE), rules)
          .chain((rule) => fc.tuple(fc.constant(rule), hitsFor(rule))),
        ([rule, events]) => {
          let c: HitCounter = EMPTY_COUNTER;
          let tick = 0;
          let streak = 0;
          let lastFree = Number.NEGATIVE_INFINITY;
          for (const { gap, occupied } of events) {
            tick += gap;
            const r = registerHit(c, tick, occupied, rule);
            if (occupied) {
              expect(r.broken).toBe(false);
              expect(r.counter).toEqual(c);
            } else {
              streak = tick - lastFree <= rule.resetTicks ? streak + 1 : 1;
              lastFree = tick;
              const shouldBreak = streak >= rule.hits;
              expect(r.broken).toBe(shouldBreak);
              if (shouldBreak) {
                streak = 0;
                lastFree = Number.NEGATIVE_INFINITY;
              } else {
                expect(r.counter.count).toBe(streak);
              }
            }
            c = r.counter;
          }
        },
      ),
    );
  });

  it("never breaks when every hit comes after more than the reset window", async () => {
    await fc.assert(
      fc.property(
        rules.filter((rule) => rule.hits > 1),
        fc.integer({ min: 1, max: 20 }),
        (rule, n) => {
          let c: HitCounter = EMPTY_COUNTER;
          for (let i = 0; i < n; i++) {
            const r = registerHit(c, i * (rule.resetTicks + 1), false, rule);
            expect(r.broken).toBe(false);
            expect(r.counter.count).toBe(1);
            c = r.counter;
          }
        },
      ),
    );
  });
});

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
  it("counters follow an independent reference model in both scopes", async () => {
    await fc.assert(
      fc.property(sequences, ([rule, steps]) => {
        const model = new Map<string, { count: number; last: number }>();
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
            const count =
              previous && tick <= previous.last + rule.resetTicks
                ? previous.count + 1
                : 1;
            model.set(key, { count, last: tick });
            const progress = count % rule.hits;
            expect(counters.hit(target, player, tick)).toEqual({
              broken: progress === 0,
              hitsLeft: rule.hits - progress,
            });
          }
        }
      }),
    );
  });

  it("ignores other hitters per player and ignores hitter identity per target", async () => {
    await fc.assert(
      fc.property(sequences, ([rule, steps]) => {
        const personal = { ...rule, scope: "perPlayer" as const };
        const shared = { ...rule, scope: "perTarget" as const };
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
