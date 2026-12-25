import * as fc from "fast-check";
import { expect, it } from "vitest";
import { AIR, blockStateOf } from "../../../../src/domain/build/blockState";
import { cellBox } from "../../../../src/domain/build/box";
import {
  undoPlan,
  unrestoredRest,
} from "../../../../src/domain/build/edit/change";
import { cornerTaps } from "../../../../src/domain/build/flow/taps";
import { cellOf } from "../../../../src/domain/shared/cells";
import { asDimensionId } from "../../../../src/domain/shared/ids";

// The saved coordinates cover the full signed 32-bit range.
const anyCell = fc
  .record({ x: fc.integer(), y: fc.integer(), z: fc.integer() })
  .map(cellOf);
const box = fc.tuple(anyCell, anyCell).map(([a, b]) => cellBox(a, b));
const state = fc.constantFrom(
  AIR,
  blockStateOf("minecraft:stone"),
  blockStateOf("minecraft:dirt"),
);
const record = fc.record(
  {
    dimensionId: fc.string().map(asDimensionId),
    changes: fc.array(
      fc.record({ cell: anyCell, before: state, after: state }),
    ),
    selection: fc.tuple(box, box).map(([before, after]) => ({
      before,
      beforeTaps: cornerTaps(before),
      after,
    })),
    keepEmpty: fc.constant(true as const),
  },
  { requiredKeys: ["dimensionId", "changes"] },
);

it("removes only the finished prefix of the Undo plan and preserves record metadata", async () => {
  await fc.assert(
    fc.property(
      record,
      fc.oneof(fc.integer(), fc.integer({ min: -1, max: 10 })),
      (original, k) => {
        const { changes, ...metadata } = original;
        const expected = undoPlan(original).slice(Math.max(0, k));
        const rest = unrestoredRest(original, k);
        expect(undoPlan(rest)).toEqual(expected);
        expect(rest).toStrictEqual({
          ...metadata,
          changes: changes.slice(0, expected.length),
        });
      },
    ),
  );
});
