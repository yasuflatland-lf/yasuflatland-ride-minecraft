import * as fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { TakeBackByHits } from "../../../src/application/shared/takeBackByHits";
import type { ItemReturn } from "../../../src/domain/shared/giveBack";
import { hitRule } from "../../../src/domain/shared/hitCounter";
import { asDimensionId, asPlayerId } from "../../../src/domain/shared/ids";
import { ticks } from "../../../src/domain/shared/ticks";

const player = asPlayerId("player");

const itemReturn = {
  item: "gear",
  dimension: asDimensionId("overworld"),
  at: { x: 1, y: 2, z: 3 },
  receiver: undefined,
};

describe("TakeBackByHits", () => {
  it("reports one hit left for a third distinct player and takes the target on the first player's return", () => {
    const remaining = vi.fn();
    const remove = vi.fn();
    const takeBack = new TakeBackByHits<string>({
      rule: hitRule(3, ticks(10), "perTarget", 2),
      itemReturnOf: () => itemReturn,
      returnItem: vi.fn(),
      remove,
      feedback: { remaining },
    });
    const third = asPlayerId("third");
    expect(takeBack.hit("a", 0, player)).toBe("counted");
    expect(takeBack.hit("a", 1, asPlayerId("second"))).toBe("counted");
    expect(takeBack.hit("a", 2, third)).toBe("counted");
    expect(remaining).toHaveBeenLastCalledWith("a", third, 1);
    expect(remove).not.toHaveBeenCalled();
    expect(takeBack.hit("a", 3, player)).toBe("taken");
    expect(remove).toHaveBeenCalledExactlyOnceWith("a");
  });

  it("runs take-back in order and stops at the first failure, even on retry", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 6 }),
        fc.integer({ min: 0, max: 1000 }),
        fc.string(),
        fc.option(fc.string().map(asPlayerId), { nil: undefined }),
        fc.option(fc.constantFrom("itemReturnOf", "release", "remove"), {
          nil: undefined,
        }),
        (hits, start, id, hitter, failure) => {
          const log: string[] = [];
          const error = new Error("take-back failed");
          const record = (step: string) => {
            log.push(step);
            if (step === failure) throw error;
          };
          const itemReturnOf = vi.fn(() => {
            record("itemReturnOf");
            return itemReturn;
          });
          const release = vi.fn(() => record("release"));
          const remove = vi.fn(() => record("remove"));
          const returnItem = vi.fn((_value: ItemReturn) =>
            record("returnItem"),
          );
          const remaining = vi.fn();
          const taken = vi.fn(() => record("taken"));
          const takeBack = new TakeBackByHits<string>({
            rule: hitRule(hits, ticks(40), "perTarget"),
            itemReturnOf,
            release,
            remove,
            returnItem,
            feedback: { remaining, taken },
          });
          for (let i = 0; i < hits - 1; i++)
            expect(takeBack.hit(id, start + i, hitter)).toBe("counted");
          expect(log).toEqual([]);
          expect(remaining.mock.calls).toEqual(
            hitter === undefined
              ? []
              : Array.from({ length: hits - 1 }, (_, i) => [
                  id,
                  hitter,
                  hits - 1 - i,
                ]),
          );
          const breakingHit = () => takeBack.hit(id, start + hits - 1, hitter);
          const sequence = ["itemReturnOf", "release", "remove", "returnItem"];
          if (hitter !== undefined) sequence.push("taken");
          if (failure === undefined) {
            expect(breakingHit()).toBe("taken");
            expect(log).toEqual(sequence);
            expect(returnItem).toHaveBeenCalledOnce();
            expect(returnItem.mock.calls[0]?.[0]).toBe(itemReturn);
            if (hitter === undefined) expect(taken).not.toHaveBeenCalled();
            else expect(taken).toHaveBeenCalledExactlyOnceWith(id, hitter);
          } else {
            expect(breakingHit).toThrow(error);
            expect(log).toEqual(
              sequence.slice(0, sequence.indexOf(failure) + 1),
            );
            expect(returnItem).not.toHaveBeenCalled();
            expect(taken).not.toHaveBeenCalled();
          }
          expect(itemReturnOf).toHaveBeenCalledExactlyOnceWith(id, hitter);
          if (failure !== "itemReturnOf")
            expect(release).toHaveBeenCalledExactlyOnceWith(id);
          if (failure === undefined || failure === "remove")
            expect(remove).toHaveBeenCalledExactlyOnceWith(id);

          if (failure === "remove") {
            for (let i = 0; i < hits - 1; i++)
              expect(takeBack.hit(id, start + hits + i, hitter)).toBe(
                "counted",
              );
            expect(() =>
              takeBack.hit(id, start + 2 * hits - 1, hitter),
            ).toThrow(error);
            expect(remove).toHaveBeenCalledTimes(2);
            expect(returnItem).not.toHaveBeenCalled();
            expect(taken).not.toHaveBeenCalled();
          }
        },
      ),
    );
  });

  it("removes and shows feedback when no item is available to return", () => {
    const remove = vi.fn();
    const returnItem = vi.fn();
    const taken = vi.fn();
    const takeBack = new TakeBackByHits<string>({
      rule: hitRule(1, ticks(40), "perTarget"),
      itemReturnOf: () => undefined,
      remove,
      returnItem,
      feedback: { remaining: vi.fn(), taken },
    });
    expect(takeBack.hit("a", 0, player)).toBe("taken");
    expect(remove).toHaveBeenCalledExactlyOnceWith("a");
    expect(returnItem).not.toHaveBeenCalled();
    expect(taken).toHaveBeenCalledExactlyOnceWith("a", player);
    expect(remove).toHaveBeenCalledBefore(taken);
  });

  it("resets the count exactly when a hit gap exceeds resetTicks", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100 }).map(ticks),
        fc.array(fc.integer({ min: -1, max: 1 }), {
          minLength: 1,
          maxLength: 20,
        }),
        (resetTicks, offsets) => {
          const hits = offsets.length + 2;
          const log: number[] = [];
          const takeBack = new TakeBackByHits<string>({
            rule: hitRule(hits, resetTicks, "perTarget"),
            itemReturnOf: () => itemReturn,
            returnItem: () => log.push(-1),
            remove: () => log.push(-2),
            feedback: { remaining: (_id, _player, left) => log.push(left) },
          });
          let tick = 0;
          let runLength = 1;
          const expected = [hits - 1];
          takeBack.hit("a", tick, player);
          for (const offset of offsets) {
            tick += resetTicks + offset;
            runLength = offset > 0 ? 1 : runLength + 1;
            expected.push(hits - runLength);
            takeBack.hit("a", tick, player);
          }
          expect(log).toEqual(expected);
        },
      ),
    );
  });

  it("skips refused hits without counting or extending the reset window", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100 }).map(ticks),
        fc.boolean(),
        (resetTicks, expires) => {
          let reason: "blocked" | undefined;
          const showRefusal = vi.fn();
          const remaining = vi.fn();
          const itemReturnOf = vi.fn(() => itemReturn);
          const returnItem = vi.fn();
          const takeBack = new TakeBackByHits<string>({
            rule: hitRule(2, resetTicks, "perTarget"),
            refusal: () => reason,
            showRefusal,
            itemReturnOf,
            returnItem,
            remove: vi.fn(),
            feedback: { remaining },
          });
          expect(takeBack.hit("a", 0, player)).toBe("counted");
          reason = "blocked";
          expect(takeBack.hit("a", resetTicks, player)).toBe("refused");
          expect(showRefusal).toHaveBeenCalledExactlyOnceWith(
            player,
            "blocked",
          );
          expect(remaining).toHaveBeenCalledExactlyOnceWith("a", player, 1);
          expect(itemReturnOf).not.toHaveBeenCalled();
          reason = undefined;
          expect(takeBack.hit("a", resetTicks + Number(expires), player)).toBe(
            expires ? "counted" : "taken",
          );
        },
      ),
    );
  });

  it("reports each hitter's own progress and reads the return for the one who finishes", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 6 }),
        fc.boolean(),
        fc.array(fc.boolean(), { minLength: 10, maxLength: 20 }),
        (hits, swap, choices) => {
          const other = asPlayerId("other");
          const itemReturnOf = vi.fn(() => itemReturn);
          const remaining = vi.fn();
          const takeBack = new TakeBackByHits<string>({
            rule: hitRule(hits, ticks(40), "perPlayer"),
            itemReturnOf,
            returnItem: vi.fn(),
            remove: vi.fn(),
            feedback: { remaining },
          });
          const hitters = [swap, !swap, ...choices].map((first) =>
            first ? player : other,
          );
          for (const [tick, hitter] of hitters.entries()) {
            const count = hitters
              .slice(0, tick + 1)
              .filter((p) => p === hitter).length;
            remaining.mockClear();
            const result = takeBack.hit("a", tick, hitter);
            if (count === hits) {
              expect(result).toBe("taken");
              expect(remaining).not.toHaveBeenCalled();
              expect(itemReturnOf).toHaveBeenCalledExactlyOnceWith("a", hitter);
              return;
            }
            expect(result).toBe("counted");
            expect(remaining).toHaveBeenCalledExactlyOnceWith(
              "a",
              hitter,
              hits - count,
            );
            expect(itemReturnOf).not.toHaveBeenCalled();
          }
          throw new Error("Neither hitter completed a run");
        },
      ),
    );
  });

  it("counts by the configured key and gives the item to the final hitter", async () => {
    await fc.assert(
      fc.property(fc.string(), (key) => {
        const first = `first:${key}`;
        const second = `second:${key}`;
        const itemReturnOf = vi.fn(
          (_target: { key: string }, receiver: typeof player | undefined) => ({
            ...itemReturn,
            receiver,
          }),
        );
        const returnItem = vi.fn();
        const takeBack = new TakeBackByHits<{ key: string }>({
          rule: hitRule(2, ticks(40), "perTarget"),
          key: (target) => target.key,
          itemReturnOf,
          returnItem,
          remove: vi.fn(),
          feedback: { remaining: vi.fn() },
        });
        const finalTarget = { key: first };
        expect(takeBack.hit({ key: first }, 0, player)).toBe("counted");
        expect(takeBack.hit({ key: second }, 1, player)).toBe("counted");
        const finalPlayer = asPlayerId("final");
        expect(takeBack.hit(finalTarget, 2, finalPlayer)).toBe("taken");
        expect(itemReturnOf).toHaveBeenCalledExactlyOnceWith(
          finalTarget,
          finalPlayer,
        );
        expect(returnItem).toHaveBeenCalledExactlyOnceWith({
          ...itemReturn,
          receiver: finalPlayer,
        });
        expect(takeBack.hit(finalTarget, 3, player)).toBe("counted");
      }),
    );
  });

  it("gives back a playerless item without showing player feedback", () => {
    const itemReturnOf = vi.fn(() => itemReturn);
    const returnItem = vi.fn();
    const remaining = vi.fn();
    const taken = vi.fn();
    const showRefusal = vi.fn();
    const takeBack = new TakeBackByHits<string>({
      rule: hitRule(2, ticks(40), "perTarget"),
      refusal: (id) => (id === "blocked" ? "blocked" : undefined),
      showRefusal,
      itemReturnOf,
      returnItem,
      remove: vi.fn(),
      feedback: { remaining, taken },
    });
    expect(takeBack.hit("a", 0, undefined)).toBe("counted");
    expect(takeBack.hit("blocked", 1, undefined)).toBe("refused");
    expect(takeBack.hit("a", 2, undefined)).toBe("taken");
    expect(itemReturnOf).toHaveBeenCalledExactlyOnceWith("a", undefined);
    expect(returnItem).toHaveBeenCalledExactlyOnceWith(itemReturn);
    expect(remaining).not.toHaveBeenCalled();
    expect(taken).not.toHaveBeenCalled();
    expect(showRefusal).not.toHaveBeenCalled();
  });
});
