import * as fc from "fast-check";
import { expect, it } from "vitest";
import { CellMarks } from "../../../../src/domain/build/terrain/marks";

it("marks each index only once, including the last partial byte", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 512 }),
      fc.array(fc.nat()),
      (count, values) => {
        const marks = new CellMarks(count);
        const seen = new Set<number>();
        for (const index of [
          count - 1,
          ...values.map((n) => n % count),
          count - 1,
        ]) {
          expect(marks.mark(index)).toBe(!seen.has(index));
          seen.add(index);
        }
      },
    ),
  );
});
