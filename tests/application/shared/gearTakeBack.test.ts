import * as fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { gearTakeBack } from "../../../src/application/shared/gearTakeBack";
import { GEAR_RECOVERY, hitRule } from "../../../src/domain/shared/hitCounter";
import {
  asDimensionId,
  asPlayerId,
  type PlayerId,
} from "../../../src/domain/shared/ids";
import { ticks } from "../../../src/domain/shared/ticks";

describe("gearTakeBack", () => {
  it("gear is taken exactly when one player completes their own run", async () => {
    const hitters = ["a", "b", "c", "d"].map(asPlayerId);
    const hits = fc.array(
      fc.record({
        hitter: fc.constantFrom(...hitters, undefined),
        gap: fc.oneof(
          fc.constantFrom(0, 100, 101),
          fc.integer({ min: 1, max: 60 }),
        ),
      }),
      { minLength: 3, maxLength: 60 },
    );
    await fc.assert(
      fc.property(hits, (events) => {
        const remove = vi.fn();
        const showHitsLeft = vi.fn();
        const takeBack = gearTakeBack<string>({
          rule: GEAR_RECOVERY,
          returns: { itemReturnOf: () => undefined, returnItem: vi.fn() },
          remove,
          showHitsLeft,
        });
        const history: { hitter: PlayerId | undefined; tick: number }[] = [];
        let tick = 0;
        for (const { hitter, gap } of events) {
          tick += gap;
          const previous = history.filter((hit) => hit.hitter === hitter);
          const last = previous.at(-1);
          const secondLast = previous.at(-2);
          const result = takeBack.hit("gear", tick, hitter);
          if (
            last &&
            tick - last.tick <= 100 &&
            secondLast &&
            last.tick - secondLast.tick <= 100
          ) {
            expect(result).toBe("taken");
            expect(remove).toHaveBeenCalledExactlyOnceWith("gear");
            expect(showHitsLeft).not.toHaveBeenCalled();
            return;
          }
          expect(result).toBe("counted");
          expect(remove).not.toHaveBeenCalled();
          if (hitter === undefined) {
            expect(showHitsLeft).not.toHaveBeenCalled();
          } else {
            const left = last && tick - last.tick <= 100 ? 1 : 2;
            expect(showHitsLeft).toHaveBeenCalledExactlyOnceWith(
              "gear",
              hitter,
              left,
            );
          }
          showHitsLeft.mockClear();
          history.push({ hitter, tick });
        }
      }),
    );
  });

  it("calls exactly the supplied parts in order with the arguments for each hit", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 6 }),
        fc.option(fc.string().map(asPlayerId), { nil: undefined }),
        fc.record({
          showTaken: fc.boolean(),
          key: fc.boolean(),
          refusal: fc.boolean(),
          showRefusal: fc.boolean(),
          release: fc.boolean(),
        }),
        (hits, hitter, include) => {
          const id = "gear";
          const itemReturn = {
            item: "gear_item",
            dimension: asDimensionId("overworld"),
            at: { x: 1, y: 2, z: 3 },
            receiver: hitter,
          };
          const calls: unknown[][] = [];
          let blocked = true;
          const takeBack = gearTakeBack<
            string,
            PlayerId | undefined,
            "occupied"
          >({
            rule: hitRule(hits, ticks(40), "perTarget"),
            returns: {
              itemReturnOf: (...args) => {
                calls.push(["itemReturnOf", ...args]);
                return itemReturn;
              },
              returnItem: (...args) => calls.push(["returnItem", ...args]),
            },
            remove: (...args) => calls.push(["remove", ...args]),
            showHitsLeft: (...args) => calls.push(["showHitsLeft", ...args]),
            showTaken: include.showTaken
              ? (...args) => calls.push(["showTaken", ...args])
              : undefined,
            key: include.key
              ? (...args) => {
                  calls.push(["key", ...args]);
                  return "stable";
                }
              : undefined,
            refusal: include.refusal
              ? (...args) => {
                  calls.push(["refusal", ...args]);
                  return blocked ? "occupied" : undefined;
                }
              : undefined,
            showRefusal: include.showRefusal
              ? (...args) => calls.push(["showRefusal", ...args])
              : undefined,
            release: include.release
              ? (...args) => calls.push(["release", ...args])
              : undefined,
          });

          if (include.refusal) {
            expect(takeBack.hit(id, 0, hitter)).toBe("refused");
            const expected: unknown[][] = [["refusal", id]];
            if (include.showRefusal && hitter !== undefined)
              expected.push(["showRefusal", hitter, "occupied"]);
            expect(calls.splice(0)).toStrictEqual(expected);
          }
          blocked = false;
          for (let k = 1; k <= hits; k++) {
            const expected: unknown[][] = [];
            if (include.refusal) expected.push(["refusal", id]);
            if (include.key) expected.push(["key", id]);
            if (k < hits) {
              if (hitter !== undefined)
                expected.push(["showHitsLeft", id, hitter, hits - k]);
            } else {
              expected.push(["itemReturnOf", id, hitter]);
              if (include.release) expected.push(["release", id]);
              expected.push(["remove", id], ["returnItem", itemReturn]);
              if (include.showTaken && hitter !== undefined)
                expected.push(["showTaken", hitter]);
            }
            expect(takeBack.hit(id, k, hitter)).toBe(
              k < hits ? "counted" : "taken",
            );
            expect(calls.splice(0)).toStrictEqual(expected);
          }
        },
      ),
    );
  });

  it("removes gear without returning an item when itemReturnOf yields undefined", () => {
    const remove = vi.fn();
    const returnItem = vi.fn();
    const takeBack = gearTakeBack<string>({
      rule: hitRule(1, ticks(40), "perTarget"),
      returns: { itemReturnOf: () => undefined, returnItem },
      remove,
      showHitsLeft: vi.fn(),
    });
    expect(takeBack.hit("gear", 0, asPlayerId("player"))).toBe("taken");
    expect(remove).toHaveBeenCalledExactlyOnceWith("gear");
    expect(returnItem).not.toHaveBeenCalled();
  });
});
