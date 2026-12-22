import * as fc from "fast-check";
import { expect, test } from "vitest";
import { exceedsEngineLimit } from "../../lib/domain/structureSize";

test.each([
  [{ x: 64, y: 384, z: 64 }, false],
  [{ x: 65, y: 384, z: 64 }, true],
  [{ x: 64, y: 385, z: 64 }, true],
  [{ x: 64, y: 384, z: 65 }, true],
] as const)("checks the engine limit for %j", (size, expected) => {
  expect(exceedsEngineLimit(size)).toBe(expected);
});

test("sizes exceed the engine limit if they extend beyond the allowed box", async () => {
  await fc.assert(
    fc.property(
      fc.record({
        x: fc.integer({ min: 1, max: 128 }),
        y: fc.integer({ min: 1, max: 768 }),
        z: fc.integer({ min: 1, max: 128 }),
      }),
      (size) => {
        expect(exceedsEngineLimit(size)).toBe(
          Math.max(size.x / 64, size.y / 384, size.z / 64) > 1,
        );
      },
    ),
  );
});
