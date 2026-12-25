import * as fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { gearTakeBack } from "../../../src/application/shared/gearTakeBack";
import { hitRule } from "../../../src/domain/shared/hitCounter";
import {
  asDimensionId,
  asPlayerId,
  type PlayerId,
} from "../../../src/domain/shared/ids";
import { ticks } from "../../../src/domain/shared/ticks";

describe("gearTakeBack", () => {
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
